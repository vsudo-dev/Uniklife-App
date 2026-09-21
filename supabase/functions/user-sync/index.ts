/* user-sync — two-way member sync with a partner platform.

   Staff actions (POST { action, ... }, gated on integrations.read/write):
     list_connections | save_connection | delete_connection
     save_mapping | save_value_map | save_ownership
     test_connection      — can we reach them, do the credentials work
     preview              — run a mapping against a sample payload, change nothing
     suggest_mapping      — propose a mapping from a sample payload
     pull | pull_all      — fetch changed members from the partner now
     push | push_all      — send our changes to the partner now
     process_inbound      — drain queued inbound events
     conflicts | resolve_conflict
     dead_letters | replay | outbound_queue

   Partner action (no staff session, HMAC-verified):
     POST ?receive=<connection key>   — their webhook lands here

   Nothing here writes a member row directly. Everything goes through the
   mapper in _shared/sync-map.ts, which enforces the column allowlist and
   refuses unmapped values, and through ownership, which decides who wins.
*/

import { corsHeaders, json, preflight } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission, serviceClient } from "../_shared/staff.ts";
import { hmacSha256Hex, sha256Hex } from "../_shared/integrations.ts";
import {
  applyMapping,
  diffForUpdate,
  readPath,
  valueMapKey,
  validateMapping,
  type MappingDoc,
  type ValueMaps,
} from "../_shared/sync-map.ts";

type Body = Record<string, unknown>;
const s = (v: unknown, d = "") => (typeof v === "string" ? v : d);

/** Inbound echoes are dropped if we wrote the same record this recently. */
const ECHO_WINDOW_MIN = 5;
/** How many queued inbound events one drain handles. */
const INBOUND_BATCH = 200;

/* ------------------------------ helpers ---------------------------------- */

async function syncableColumns(sb: ReturnType<typeof serviceClient>): Promise<string[]> {
  const { data } = await sb.rpc("sync_syncable_columns");
  return Array.isArray(data) ? data.map(String) : [];
}

async function loadValueMaps(
  sb: ReturnType<typeof serviceClient>,
  connectionId: string,
): Promise<ValueMaps> {
  const { data } = await sb
    .from("sync_value_map")
    .select("map_name, external_value, local_value")
    .eq("connection_id", connectionId);
  const out: ValueMaps = {};
  for (const r of data ?? []) {
    const row = r as { map_name: string; external_value: string; local_value: string };
    (out[row.map_name] ??= {})[valueMapKey(row.external_value)] = row.local_value;
  }
  return out;
}

async function loadOwnership(
  sb: ReturnType<typeof serviceClient>,
  connectionId: string,
): Promise<Record<string, "local" | "remote" | "both">> {
  const { data } = await sb
    .from("sync_field_ownership")
    .select("canonical_field, owner")
    .eq("connection_id", connectionId);
  const out: Record<string, "local" | "remote" | "both"> = {};
  for (const r of data ?? []) {
    const row = r as { canonical_field: string; owner: "local" | "remote" | "both" };
    out[row.canonical_field] = row.owner;
  }
  return out;
}

async function loadMapping(
  sb: ReturnType<typeof serviceClient>,
  connectionId: string,
  direction: "in" | "out",
): Promise<MappingDoc> {
  const { data } = await sb
    .from("sync_field_mappings")
    .select("mapping")
    .eq("connection_id", connectionId)
    .eq("direction", direction)
    .maybeSingle();
  const m = (data as { mapping?: unknown } | null)?.mapping;
  return (m && typeof m === "object" ? m : { fields: [] }) as MappingDoc;
}

/** Vault secrets are read through a definer RPC; never stored in a table. */
async function readSecret(
  sb: ReturnType<typeof serviceClient>,
  ref: string | null,
): Promise<string | null> {
  if (!ref) return null;
  // Env first so a connection can be driven by function secrets without Vault.
  const fromEnv = Deno.env.get(ref);
  if (fromEnv) return fromEnv;
  const { data } = await sb.rpc("sync_read_secret", { p_name: ref });
  return typeof data === "string" && data ? data : null;
}

/**
 * A handle must be unique and not null. A partner username will eventually
 * collide with one already here, and failing the whole record over a display
 * name would be the wrong trade — so we suffix rather than reject, and only
 * when creating.
 */
async function freeHandle(
  sb: ReturnType<typeof serviceClient>,
  want: string,
): Promise<string> {
  const base = (want || "member").toLowerCase().replace(/[^a-z0-9_.]/g, "").slice(0, 24) || "member";
  for (let i = 0; i < 25; i++) {
    const candidate = i === 0 ? base : `${base}${i}`;
    const { data } = await sb.from("profiles").select("id").eq("handle", candidate).maybeSingle();
    if (!data) return candidate;
  }
  return `${base}${Date.now().toString(36).slice(-5)}`;
}

/* --------------------------- inbound application -------------------------- */

type ApplyOutcome = {
  status: "applied" | "skipped" | "failed";
  reason?: string;
  userId?: string;
  changed?: string[];
};

/**
 * Apply one mapped partner record.
 *
 * The identity link is the spine: a partner record id is bound to a profile
 * once and everything afterwards follows the link. We never match on email —
 * `profiles.email` is nullable with no unique index here, so an email match
 * can return several rows and merge two people with no error.
 */
async function applyRecord(
  sb: ReturnType<typeof serviceClient>,
  conn: { id: string; key: string; max_rows_per_run: number },
  externalId: string,
  payload: unknown,
  mapping: MappingDoc,
  valueMaps: ValueMaps,
  owners: Record<string, "local" | "remote" | "both">,
  allowlist: string[],
  opts: { createMissing: boolean },
): Promise<ApplyOutcome> {
  if (!externalId) return { status: "failed", reason: "record has no external id" };

  const mapped = applyMapping(payload, mapping, valueMaps, allowlist);
  if (mapped.errors.length) {
    return { status: "failed", reason: mapped.errors.join("; ") };
  }

  const { data: link } = await sb
    .from("sync_identity_links")
    .select("user_id")
    .eq("connection_id", conn.id)
    .eq("external_id", externalId)
    .maybeSingle();

  const linkedUserId = (link as { user_id?: string } | null)?.user_id ?? null;

  /* ---- existing member: diff, respect ownership, write only what moved --- */
  if (linkedUserId) {
    const { data: cur } = await sb
      .from("profiles")
      .select(allowlist.join(","))
      .eq("id", linkedUserId)
      .maybeSingle();
    if (!cur) return { status: "failed", reason: "linked profile no longer exists" };

    // Cast through unknown: the column list is built at runtime from the SQL
    // allowlist, so the client cannot infer a row type for it.
    const d = diffForUpdate(mapped.values, cur as unknown as Record<string, unknown>, owners);

    for (const c of d.conflicts) {
      await sb.from("sync_conflicts").insert({
        connection_id: conn.id,
        user_id: linkedUserId,
        canonical_field: c.field,
        local_value: c.local,
        remote_value: c.remote,
      });
    }

    if (!Object.keys(d.update).length) {
      /* "No change" and "we refused the change" look identical from the
         outside and are completely different problems. An admin seeing "no
         change" reasonably concludes the partner sent the same values again;
         if the truth is that every incoming field is owned by this platform
         and was discarded, they would go looking in the wrong place — at the
         partner's payload rather than at their own ownership settings. Name
         the fields that were ignored. */
      const reason = d.ignored.length
        ? `ignored: this platform owns ${d.ignored.join(", ")}`
        : "no change";
      return { status: "skipped", reason, userId: linkedUserId };
    }

    const { error } = await sb
      .from("profiles")
      .update({ ...d.update, updated_by_origin: `sync:${conn.key}` })
      .eq("id", linkedUserId);
    if (error) return { status: "failed", reason: error.message, userId: linkedUserId };

    await sb
      .from("sync_identity_links")
      .update({ last_pulled_at: new Date().toISOString() })
      .eq("connection_id", conn.id)
      .eq("external_id", externalId);

    return { status: "applied", userId: linkedUserId, changed: Object.keys(d.update) };
  }

  /* ---- unlinked: create, or report and stop --------------------------- */
  if (!opts.createMissing) {
    return { status: "skipped", reason: "no identity link and creating members is off" };
  }

  const email = mapped.values.email;
  if (!email) return { status: "failed", reason: "cannot create a member without an email" };

  // An account may already exist from another route. Linking it is right;
  // silently rewriting it is not, so we link and let the next sync diff it.
  const { data: existing } = await sb
    .from("profiles")
    .select("id")
    .eq("email", email)
    .limit(2);
  if ((existing ?? []).length > 1) {
    return { status: "failed", reason: `email ${email} matches more than one member — link it by hand` };
  }
  let userId = (existing?.[0] as { id?: string } | undefined)?.id ?? null;

  if (!userId) {
    const { data: created, error: cErr } = await sb.auth.admin.createUser({
      email,
      email_confirm: true,
      password: crypto.randomUUID(),
    });
    if (cErr || !created?.user) {
      return { status: "failed", reason: cErr?.message ?? "could not create the account" };
    }
    userId = created.user.id;

    const handle = await freeHandle(sb, mapped.values.handle ?? email.split("@")[0]);
    const { error: pErr } = await sb.from("profiles").upsert(
      {
        id: userId,
        email,
        handle,
        name: mapped.values.name ?? email.split("@")[0],
        phone: mapped.values.phone ?? null,
        city: mapped.values.city ?? null,
        company: mapped.values.company ?? null,
        uniklife_journey: mapped.values.uniklife_journey ?? "boss",
        uniklife_enrolled: true,
        updated_by_origin: `sync:${conn.key}`,
      },
      { onConflict: "id" },
    );
    if (pErr) return { status: "failed", reason: pErr.message, userId };
  }

  const { error: lErr } = await sb.from("sync_identity_links").insert({
    connection_id: conn.id,
    user_id: userId,
    external_id: externalId,
    last_pulled_at: new Date().toISOString(),
  });
  if (lErr) return { status: "failed", reason: `link failed: ${lErr.message}`, userId };

  return { status: "applied", userId, changed: Object.keys(mapped.values) };
}

/* --------------------------------- serve --------------------------------- */

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const sb = serviceClient();
  const url = new URL(req.url);
  const receiveKey = url.searchParams.get("receive");

  /* ---------------- partner webhook: no staff session -------------------- */
  if (receiveKey) {
    const raw = await req.text();
    const { data: connRow } = await sb
      .from("sync_connections")
      .select("*")
      .eq("key", receiveKey)
      .maybeSingle();
    const conn = connRow as Record<string, unknown> | null;
    if (!conn || conn.active !== true) return json({ error: "unknown connection" }, 404);

    // Standard Webhooks shape: sign "<id>.<timestamp>.<body>".
    const secret = await readSecret(sb, s(conn.hmac_secret_ref) || null);
    const sigHeader = req.headers.get("webhook-signature") ?? req.headers.get("x-uniklife-signature") ?? "";
    const msgId = req.headers.get("webhook-id") ?? crypto.randomUUID();
    const ts = req.headers.get("webhook-timestamp") ?? "";

    if (secret) {
      const expected = await hmacSha256Hex(secret, `${msgId}.${ts}.${raw}`);
      // Accept either "v1,<sig>" (Standard Webhooks) or a bare hex signature.
      const provided = sigHeader.split(",").pop()?.trim() ?? "";
      if (!provided || provided !== expected) return json({ error: "bad signature" }, 401);
      // Replay window: a signature is only good for five minutes.
      const skew = Math.abs(Date.now() / 1000 - Number(ts || 0));
      if (!ts || !Number.isFinite(skew) || skew > 300) return json({ error: "stale timestamp" }, 401);
    }

    let payload: unknown = {};
    try {
      payload = JSON.parse(raw || "{}");
    } catch {
      return json({ error: "body is not JSON" }, 400);
    }

    // Queue and return fast. Applying happens in process_inbound so a slow
    // write can never make the partner think delivery failed and retry.
    const { error } = await sb.from("sync_inbound_events").insert({
      connection_id: conn.id as string,
      external_event_id: msgId,
      topic: s((payload as Body).type) || s((payload as Body).topic) || "user.updated",
      payload,
    });
    // A duplicate is success: the partner retried something we already hold.
    if (error && !error.message.includes("duplicate")) {
      return json({ error: error.message }, 500);
    }
    return json({ ok: true, queued: true });
  }

  /* ------------------------------ staff API ------------------------------ */
  const body = (await req.json().catch(() => ({}))) as Body;
  const action = s(body.action);

  /* Cron authenticates with the shared secret rather than a session, the same
     way integrations-dispatch does. It is allowed only the three scheduled
     actions — a leaked cron secret should not be able to rewrite a mapping. */
  const cronSecret = Deno.env.get("INTEGRATIONS_CRON_SECRET") ?? "";
  const isCron =
    !!cronSecret && req.headers.get("x-integrations-cron") === cronSecret;
  const CRON_ACTIONS = new Set(["process_inbound", "push_all", "pull_all"]);

  let user: Awaited<ReturnType<typeof callerUser>> = null;
  if (!isCron) {
    user = await callerUser(req);
    if (!user) return json({ error: "Not signed in" }, 401);
  } else if (!CRON_ACTIONS.has(action)) {
    return json({ error: "cron may not call this action" }, 403);
  }

  const canRead =
    isCron ||
    (await hasStaffPermission(user, "integrations.read")) ||
    (await hasStaffPermission(user, "admin.access"));
  if (!canRead) return json({ error: "Forbidden" }, 403);

  const needWrite = async () =>
    isCron ||
    (await hasStaffPermission(user, "integrations.write")) ||
    (await hasStaffPermission(user, "admin.access"));

  const connById = async (id: string) => {
    const { data } = await sb.from("sync_connections").select("*").eq("id", id).maybeSingle();
    return data as Record<string, unknown> | null;
  };

  try {
    switch (action) {
      case "list_connections": {
        const { data } = await sb
          .from("sync_connections")
          .select("*")
          .order("created_at", { ascending: false });
        // Secret *references* are safe to show; the secrets themselves never load.
        return json({ connections: data ?? [] });
      }

      case "save_connection": {
        if (!(await needWrite())) return json({ error: "Forbidden" }, 403);
        const id = s(body.id);
        const row = {
          key: s(body.key).trim().toLowerCase().replace(/[^a-z0-9_]/g, "_"),
          name: s(body.name).trim(),
          base_url: s(body.base_url).trim() || null,
          push_path: s(body.push_path).trim() || "/users/sync",
          pull_path: s(body.pull_path).trim() || "/users",
          list_key: s(body.list_key).trim() || "data",
          id_path: s(body.id_path).trim() || "id",
          direction: ["in", "out", "both"].includes(s(body.direction)) ? s(body.direction) : "both",
          active: body.active === true,
          auth_secret_ref: s(body.auth_secret_ref).trim() || null,
          hmac_secret_ref: s(body.hmac_secret_ref).trim() || null,
          max_rows_per_run: Number(body.max_rows_per_run) > 0 ? Number(body.max_rows_per_run) : 500,
          notes: s(body.notes) || null,
          updated_at: new Date().toISOString(),
        };
        if (!row.key || !row.name) return json({ error: "key and name are required" }, 400);
        const q = id
          ? await sb.from("sync_connections").update(row).eq("id", id).select("*").maybeSingle()
          : await sb.from("sync_connections").insert(row).select("*").maybeSingle();
        if (q.error) return json({ error: q.error.message }, 400);
        return json({ connection: q.data });
      }

      case "delete_connection": {
        if (!(await needWrite())) return json({ error: "Forbidden" }, 403);
        const { error } = await sb.from("sync_connections").delete().eq("id", s(body.id));
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true });
      }

      case "save_mapping": {
        if (!(await needWrite())) return json({ error: "Forbidden" }, 403);
        const connectionId = s(body.connection_id);
        const direction = s(body.direction) === "out" ? "out" : "in";
        const mapping = (body.mapping ?? { fields: [] }) as MappingDoc;
        const allow = await syncableColumns(sb);
        const maps = await loadValueMaps(sb, connectionId);
        const check = validateMapping(mapping, allow, Object.keys(maps));
        // Errors block the save; warnings are returned for the admin to judge.
        if (check.errors.length) return json({ error: check.errors.join("; "), ...check }, 400);
        const { error } = await sb.from("sync_field_mappings").upsert(
          { connection_id: connectionId, direction, mapping, updated_at: new Date().toISOString() },
          { onConflict: "connection_id,direction" },
        );
        if (error) return json({ error: error.message }, 400);
        return json({ ok: true, ...check });
      }

      case "save_value_map": {
        if (!(await needWrite())) return json({ error: "Forbidden" }, 403);
        const connectionId = s(body.connection_id);
        const mapName = s(body.map_name) || "member_level";
        const entries = Array.isArray(body.entries) ? body.entries : [];
        const rows = entries
          .map((e) => e as { external_value?: string; local_value?: string })
          .filter((e) => s(e.external_value).trim() && s(e.local_value).trim())
          .map((e) => ({
            connection_id: connectionId,
            map_name: mapName,
            external_value: s(e.external_value).trim(),
            local_value: s(e.local_value).trim(),
          }));
        await sb.from("sync_value_map").delete().eq("connection_id", connectionId).eq("map_name", mapName);
        if (rows.length) {
          const { error } = await sb.from("sync_value_map").insert(rows);
          if (error) return json({ error: error.message }, 400);
        }
        return json({ ok: true, count: rows.length });
      }

      case "save_ownership": {
        if (!(await needWrite())) return json({ error: "Forbidden" }, 403);
        const connectionId = s(body.connection_id);
        const owners = (body.owners ?? {}) as Record<string, string>;
        const rows = Object.entries(owners)
          .filter(([, v]) => ["local", "remote", "both"].includes(v))
          .map(([canonical_field, owner]) => ({ connection_id: connectionId, canonical_field, owner }));
        await sb.from("sync_field_ownership").delete().eq("connection_id", connectionId);
        if (rows.length) {
          const { error } = await sb.from("sync_field_ownership").insert(rows);
          if (error) return json({ error: error.message }, 400);
        }
        return json({ ok: true, count: rows.length });
      }

      /* ---- test: can we reach them, and do the credentials work? -------- */
      case "test_connection": {
        const conn = await connById(s(body.connection_id));
        if (!conn) return json({ error: "unknown connection" }, 404);
        const base = s(conn.base_url);
        const checks: { name: string; ok: boolean; detail: string }[] = [];

        const token = await readSecret(sb, s(conn.auth_secret_ref) || null);
        checks.push({
          name: "Credential",
          ok: !!token,
          detail: token
            ? `resolved from "${s(conn.auth_secret_ref)}"`
            : `no secret found for "${s(conn.auth_secret_ref) || "(not set)"}" — set it as a function secret or in Vault`,
        });

        const hmac = await readSecret(sb, s(conn.hmac_secret_ref) || null);
        checks.push({
          name: "Webhook secret",
          ok: !!hmac,
          detail: hmac
            ? "resolved — inbound signatures will be verified"
            : "not set — inbound webhooks will be accepted UNVERIFIED. Set one before going live.",
        });

        if (!base) {
          checks.push({ name: "Reachability", ok: false, detail: "no base URL set, so nothing to call" });
        } else {
          const started = Date.now();
          try {
            const res = await fetch(base, {
              headers: token ? { Authorization: `Bearer ${token}` } : {},
              signal: AbortSignal.timeout(8000),
            });
            checks.push({
              name: "Reachability",
              ok: res.status < 500,
              detail: `HTTP ${res.status} in ${Date.now() - started}ms`,
            });
          } catch (e) {
            checks.push({
              name: "Reachability",
              ok: false,
              detail: e instanceof Error ? e.message : "request failed",
            });
          }
        }

        const mapping = await loadMapping(sb, conn.id as string, "in");
        const allow = await syncableColumns(sb);
        const maps = await loadValueMaps(sb, conn.id as string);
        const v = validateMapping(mapping, allow, Object.keys(maps));
        checks.push({
          name: "Inbound mapping",
          ok: v.errors.length === 0 && (mapping.fields?.length ?? 0) > 0,
          detail: mapping.fields?.length
            ? v.errors.length
              ? v.errors.join("; ")
              : v.warnings.length
                ? `valid, with warnings: ${v.warnings.join("; ")}`
                : "valid"
            : "no inbound mapping configured yet",
        });

        checks.push({
          name: "Active",
          ok: conn.active === true,
          detail: conn.active === true ? "connection is live" : "connection is off — nothing will sync",
        });

        return json({ ok: checks.every((c) => c.ok), checks });
      }

      /* ---- preview: run the mapping, write nothing ---------------------- */
      case "preview": {
        const conn = await connById(s(body.connection_id));
        if (!conn) return json({ error: "unknown connection" }, 404);
        const allow = await syncableColumns(sb);
        const maps = await loadValueMaps(sb, conn.id as string);
        const mapping = (body.mapping as MappingDoc) ?? (await loadMapping(sb, conn.id as string, "in"));
        const sample = body.sample ?? {};
        const records = Array.isArray(sample) ? sample : [sample];
        const out = records.slice(0, 20).map((rec, i) => {
          const m = applyMapping(rec, mapping, maps, allow);
          return { index: i, values: m.values, errors: m.errors };
        });
        const v = validateMapping(mapping, allow, Object.keys(maps));
        return json({ results: out, ...v });
      }

      /* ---- AI: propose a mapping from a real payload -------------------- */
      case "suggest_mapping": {
        const allow = await syncableColumns(sb);
        const sample = body.sample ?? {};
        const suggestion = await suggestMapping(sample, allow);
        return json(suggestion);
      }

      /* ---- pull: fetch changed members from the partner ----------------- */
      case "pull": {
        if (!(await needWrite())) return json({ error: "Forbidden" }, 403);
        const conn = await connById(s(body.connection_id));
        if (!conn) return json({ error: "unknown connection" }, 404);
        if (conn.active !== true) return json({ error: "connection is off" }, 400);
        if (!s(conn.base_url)) return json({ error: "no base URL configured" }, 400);

        const runStarted = new Date().toISOString();
        const { data: cursorRow } = await sb
          .from("sync_cursors")
          .select("watermark")
          .eq("connection_id", conn.id)
          .eq("resource", "users")
          .maybeSingle();
        const since = (cursorRow as { watermark?: string } | null)?.watermark ?? null;

        const token = await readSecret(sb, s(conn.auth_secret_ref) || null);
        /* Shape comes from the connection so the SCHEDULED pull uses it too.
           A body override is still honoured, which is handy while working out
           what a new partner's API looks like — but it must never be the only
           place these live, or cron silently falls back to the defaults and
           fails for any partner not keyed on "id". See migration 0227. */
        const listPath = s(body.path) || s(conn.pull_path) || "/users";
        const u = new URL(s(conn.base_url).replace(/\/$/, "") + listPath);
        if (since) u.searchParams.set("updated_since", since);
        u.searchParams.set("limit", String(conn.max_rows_per_run ?? 500));

        let remote: unknown;
        try {
          const res = await fetch(u.toString(), {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            signal: AbortSignal.timeout(20000),
          });
          if (!res.ok) return json({ error: `partner returned HTTP ${res.status}` }, 502);
          remote = await res.json();
        } catch (e) {
          return json({ error: e instanceof Error ? e.message : "pull failed" }, 502);
        }

        const listKey = s(body.list_key) || s(conn.list_key) || "data";
        const rows: unknown[] = Array.isArray(remote)
          ? remote
          : Array.isArray((remote as Body)[listKey])
            ? ((remote as Body)[listKey] as unknown[])
            : [];

        const idPath = s(body.id_path) || s(conn.id_path) || "id";
        const mapping = await loadMapping(sb, conn.id as string, "in");
        const maps = await loadValueMaps(sb, conn.id as string);
        const owners = await loadOwnership(sb, conn.id as string);
        const allow = await syncableColumns(sb);
        const createMissing = body.create_missing !== false;

        const summary = { total: rows.length, applied: 0, skipped: 0, failed: 0 };
        const failures: { external_id: string; reason: string }[] = [];

        for (const rec of rows.slice(0, conn.max_rows_per_run as number)) {
          /* readPath, not a flat key lookup: a partner whose id sits at
             `meta.record_id` is not unusual, and the mapper already reads
             paths that way — two different notions of "where a field is"
             within one feature is how configuration becomes guesswork. */
          const externalId = String(
            readPath(rec, idPath) ?? (rec as Body).id ?? (rec as Body).user_id ?? "",
          );
          const r = await applyRecord(
            sb,
            { id: conn.id as string, key: s(conn.key), max_rows_per_run: conn.max_rows_per_run as number },
            externalId,
            rec,
            mapping,
            maps,
            owners,
            allow,
            { createMissing },
          );
          summary[r.status === "applied" ? "applied" : r.status === "skipped" ? "skipped" : "failed"]++;
          if (r.status === "failed") {
            failures.push({ external_id: externalId, reason: r.reason ?? "unknown" });
            await sb.from("sync_dead_letters").insert({
              connection_id: conn.id,
              direction: "in",
              payload: rec as Body,
              error: r.reason ?? "unknown",
            });
          }
        }

        /* The watermark advances to when the run STARTED, never to the newest
           record seen: anything modified while the run was in flight would
           otherwise be skipped forever. */
        await sb.from("sync_cursors").upsert(
          {
            connection_id: conn.id,
            resource: "users",
            watermark: summary.failed === 0 ? runStarted : since,
            run_started_at: runStarted,
            last_ok: summary.failed === 0,
            last_error: failures[0]?.reason ?? null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "connection_id,resource" },
        );

        return json({ ...summary, failures: failures.slice(0, 25) });
      }

      /* ---- process the inbound queue ------------------------------------ */
      case "process_inbound": {
        const { data: pending } = await sb
          .from("sync_inbound_events")
          .select("*")
          .eq("status", "pending")
          .order("received_at", { ascending: true })
          .limit(INBOUND_BATCH);

        const summary = { total: (pending ?? []).length, applied: 0, skipped: 0, failed: 0 };

        for (const ev of pending ?? []) {
          const e = ev as Record<string, unknown>;
          const conn = await connById(e.connection_id as string);
          if (!conn) {
            await sb.from("sync_inbound_events")
              .update({ status: "failed", error: "connection gone", processed_at: new Date().toISOString() })
              .eq("id", e.id as string);
            summary.failed++;
            continue;
          }

          const payload = (e.payload ?? {}) as Body;
          const record = (payload.data ?? payload.user ?? payload) as Body;
          const externalId = String(record.id ?? record.user_id ?? payload.external_id ?? "");

          /* Echo check: did we write this same record a moment ago? If so this
             is our own change coming back, and applying it would start the
             loop that never ends. */
          const cutoff = new Date(Date.now() - ECHO_WINDOW_MIN * 60_000).toISOString();
          const { data: echo } = await sb
            .from("sync_outbound_correlations")
            .select("id")
            .eq("connection_id", conn.id)
            .eq("external_id", externalId)
            .gte("written_at", cutoff)
            .limit(1);
          if ((echo ?? []).length) {
            await sb.from("sync_inbound_events")
              .update({ status: "skipped", skip_reason: "echo of our own write", processed_at: new Date().toISOString() })
              .eq("id", e.id as string);
            summary.skipped++;
            continue;
          }

          const mapping = await loadMapping(sb, conn.id as string, "in");
          const maps = await loadValueMaps(sb, conn.id as string);
          const owners = await loadOwnership(sb, conn.id as string);
          const allow = await syncableColumns(sb);

          const r = await applyRecord(
            sb,
            { id: conn.id as string, key: s(conn.key), max_rows_per_run: conn.max_rows_per_run as number },
            externalId,
            record,
            mapping,
            maps,
            owners,
            allow,
            { createMissing: true },
          );

          await sb.from("sync_inbound_events")
            .update({
              status: r.status === "applied" ? "applied" : r.status === "skipped" ? "skipped" : "failed",
              skip_reason: r.status === "skipped" ? r.reason : null,
              error: r.status === "failed" ? r.reason : null,
              attempts: (Number(e.attempts) || 0) + 1,
              processed_at: new Date().toISOString(),
            })
            .eq("id", e.id as string);

          if (r.status === "failed") {
            await sb.from("sync_dead_letters").insert({
              connection_id: conn.id,
              direction: "in",
              payload: record,
              error: r.reason ?? "unknown",
            });
          }
          summary[r.status === "applied" ? "applied" : r.status === "skipped" ? "skipped" : "failed"]++;
        }

        return json(summary);
      }

      /* ---- outbound: enqueue member changes, then deliver them ---------- */
      case "push_all":
      case "push": {
        if (!(await needWrite())) return json({ error: "Forbidden" }, 403);
        const { data: conns } = await sb
          .from("sync_connections")
          .select("*")
          .eq("active", true)
          .in("direction", ["out", "both"]);

        const only = s(body.connection_id);
        const targets = (conns ?? []).filter((c) => !only || (c as Body).id === only);
        const totals = { enqueued: 0, sent: 0, failed: 0, dead: 0 };

        for (const cRow of targets) {
          const conn = cRow as Record<string, unknown>;
          totals.enqueued += await enqueueOutbound(sb, conn);
          const d = await deliverOutbound(sb, conn);
          totals.sent += d.sent;
          totals.failed += d.failed;
          totals.dead += d.dead;
        }
        return json({ connections: targets.length, ...totals });
      }

      /* ---- pull every active inbound connection (what cron calls) ------- */
      case "pull_all": {
        if (!(await needWrite())) return json({ error: "Forbidden" }, 403);
        const { data: conns } = await sb
          .from("sync_connections")
          .select("id, key")
          .eq("active", true)
          .in("direction", ["in", "both"])
          .not("base_url", "is", null);
        // Delegated to the single-connection path so there is one pull
        // implementation, not two that drift.
        const results: Record<string, unknown>[] = [];
        for (const c of conns ?? []) {
          const r = await fetch(req.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-integrations-cron": cronSecret,
            },
            body: JSON.stringify({ action: "pull", connection_id: (c as Body).id }),
          }).then((x) => x.json()).catch((e) => ({ error: String(e) }));
          results.push({ connection: (c as Body).key, ...r });
        }
        return json({ connections: results.length, results });
      }

      case "outbound_queue": {
        const { data } = await sb
          .from("sync_outbound_queue")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100);
        return json({ queue: data ?? [] });
      }

      case "conflicts": {
        const { data } = await sb
          .from("sync_conflicts")
          .select("*")
          .eq("resolution", "unresolved")
          .order("detected_at", { ascending: false })
          .limit(100);
        return json({ conflicts: data ?? [] });
      }

      case "dead_letters": {
        const { data } = await sb
          .from("sync_dead_letters")
          .select("*")
          .is("replayed_at", null)
          .order("created_at", { ascending: false })
          .limit(100);
        return json({ dead_letters: data ?? [] });
      }

      /* ---- replay one dead letter ---------------------------------------
         A dead letter is a payload we could not apply — usually a level value
         nobody had added to the map yet. The fix is to add the mapping and
         replay, so the correct path is: put the payload back on the normal
         queue and let the ordinary processor handle it, rather than a second
         apply path that could drift from the first. */
      case "replay": {
        if (!(await needWrite())) return json({ error: "Forbidden" }, 403);
        const { data: dlRow } = await sb
          .from("sync_dead_letters")
          .select("*")
          .eq("id", s(body.id))
          .maybeSingle();
        const dl = dlRow as Record<string, unknown> | null;
        if (!dl) return json({ error: "unknown dead letter" }, 404);
        if (dl.replayed_at) return json({ error: "already replayed" }, 400);

        if (s(dl.direction) === "in") {
          const { error } = await sb.from("sync_inbound_events").insert({
            connection_id: dl.connection_id as string,
            // A fresh id: the original was consumed, and reusing it would be
            // deduplicated away as a redelivery of something already handled.
            external_event_id: `replay_${dl.id}`,
            topic: "user.updated",
            payload: dl.payload,
          });
          if (error) return json({ error: error.message }, 400);
        } else {
          const p = (dl.payload ?? {}) as Body;
          const { data: linkRow } = await sb
            .from("sync_identity_links")
            .select("user_id")
            .eq("connection_id", dl.connection_id as string)
            .eq("external_id", s(p.external_id))
            .maybeSingle();
          const uid = (linkRow as { user_id?: string } | null)?.user_id;
          if (!uid) return json({ error: "no identity link for that record any more" }, 400);
          const { error } = await sb.from("sync_outbound_queue").insert({
            connection_id: dl.connection_id as string,
            user_id: uid,
            domain_event_id: null,
            topic: s(p.type) || "user.updated",
            payload: p,
          });
          if (error) return json({ error: error.message }, 400);
        }

        await sb.from("sync_dead_letters")
          .update({ replayed_at: new Date().toISOString() })
          .eq("id", dl.id as string);
        return json({ ok: true, direction: s(dl.direction) });
      }

      /* ---- resolve a conflict -------------------------------------------
         A conflict is a field both sides claim and disagree about. Resolving
         it is a decision, so it is recorded with who made it — and choosing
         "theirs" actually writes the value, rather than only marking the row
         resolved and leaving the two systems still disagreeing. */
      case "resolve_conflict": {
        if (!(await needWrite())) return json({ error: "Forbidden" }, 403);
        const keep = s(body.keep);
        if (keep !== "local" && keep !== "remote") {
          return json({ error: "keep must be 'local' or 'remote'" }, 400);
        }
        const { data: cRow } = await sb
          .from("sync_conflicts")
          .select("*")
          .eq("id", s(body.id))
          .maybeSingle();
        const c = cRow as Record<string, unknown> | null;
        if (!c) return json({ error: "unknown conflict" }, 404);
        if (s(c.resolution) !== "unresolved") return json({ error: "already resolved" }, 400);

        if (keep === "remote") {
          const allow = await syncableColumns(sb);
          const field = s(c.canonical_field);
          if (!allow.includes(field)) return json({ error: `${field} is not syncable` }, 400);
          const { data: connRow } = await sb
            .from("sync_connections").select("key").eq("id", c.connection_id as string).maybeSingle();
          const { error } = await sb
            .from("profiles")
            .update({
              [field]: c.remote_value,
              updated_by_origin: `sync:${s((connRow as Body | null)?.key)}`,
            })
            .eq("id", c.user_id as string);
          if (error) return json({ error: error.message }, 400);
        }

        await sb.from("sync_conflicts")
          .update({
            resolution: keep === "local" ? "kept_local" : "kept_remote",
            resolved_at: new Date().toISOString(),
            resolved_by: user?.id ?? null,
          })
          .eq("id", c.id as string);
        return json({ ok: true, kept: keep });
      }

      default:
        return json({ error: `unknown action "${action}"` }, 400);
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "user-sync failed" }, 500);
  }
});

/* ------------------------------- outbound --------------------------------- */

/** Member topics worth telling a partner about. */
const OUTBOUND_TOPICS = ["user.created", "user.level_changed", "user.updated"];
/** Six tries over roughly a day; the reconciliation pull is the backstop. */
const OUT_MAX_ATTEMPTS = 6;
const OUT_BATCH = 100;

/**
 * Move member changes from the event bus onto one connection's queue.
 *
 * The echo rule: an event caused by this very connection is skipped, so a
 * change they sent us is never sent straight back. A change caused by a
 * *different* connection is not skipped — partner B still needs to hear about
 * what partner A did.
 */
async function enqueueOutbound(
  sb: ReturnType<typeof serviceClient>,
  conn: Record<string, unknown>,
): Promise<number> {
  const connId = conn.id as string;
  const connKey = s(conn.key);

  const { data: cur } = await sb
    .from("sync_cursors")
    .select("watermark")
    .eq("connection_id", connId)
    .eq("resource", "outbound")
    .maybeSingle();
  const since = (cur as { watermark?: string } | null)?.watermark ?? null;
  const runStarted = new Date().toISOString();

  let q = sb
    .from("domain_events")
    .select("id, topic, aggregate_id, payload, created_at")
    .in("topic", OUTBOUND_TOPICS)
    .order("created_at", { ascending: true })
    .limit(OUT_BATCH);
  if (since) q = q.gt("created_at", since);
  const { data: events } = await q;

  let enqueued = 0;
  for (const evRow of events ?? []) {
    const ev = evRow as Record<string, unknown>;
    const payload = (ev.payload ?? {}) as Body;

    // Our own echo — skip.
    if (s(payload.origin) === `sync:${connKey}`) continue;

    const userId = s(payload.user_id) || s(ev.aggregate_id);
    if (!userId) continue;

    // Only members this partner already knows about get updates; creating
    // members on their side is a separate decision, not a side effect.
    const { data: link } = await sb
      .from("sync_identity_links")
      .select("external_id")
      .eq("connection_id", connId)
      .eq("user_id", userId)
      .maybeSingle();
    if (!link) continue;

    // Consent is a WHERE clause, not a policy document: no consent, no share.
    const { data: prof } = await sb
      .from("profiles")
      .select("sync_consent_at")
      .eq("id", userId)
      .maybeSingle();
    if (!(prof as { sync_consent_at?: string } | null)?.sync_consent_at) continue;

    const { error } = await sb.from("sync_outbound_queue").insert({
      connection_id: connId,
      user_id: userId,
      domain_event_id: ev.id as string,
      topic: s(ev.topic),
      payload: { ...payload, external_id: (link as Body).external_id },
    });
    if (!error) enqueued++;
  }

  await sb.from("sync_cursors").upsert(
    {
      connection_id: connId,
      resource: "outbound",
      watermark: runStarted,
      run_started_at: runStarted,
      last_ok: true,
      updated_at: runStarted,
    },
    { onConflict: "connection_id,resource" },
  );

  return enqueued;
}

/**
 * Deliver what is queued, mapped into the partner's own field names.
 *
 * A correlation row is written BEFORE the request goes out, never after: if it
 * were written afterwards and their webhook beat our own bookkeeping back to
 * us, we would fail to recognise our own change and start the loop.
 */
async function deliverOutbound(
  sb: ReturnType<typeof serviceClient>,
  conn: Record<string, unknown>,
): Promise<{ sent: number; failed: number; dead: number }> {
  const connId = conn.id as string;
  const out = { sent: 0, failed: 0, dead: 0 };
  const target = s(conn.base_url);
  if (!target) return out;

  const { data: due } = await sb
    .from("sync_outbound_queue")
    .select("*")
    .in("status", ["pending", "failed"])
    .eq("connection_id", connId)
    .lte("next_attempt_at", new Date().toISOString())
    .order("next_attempt_at", { ascending: true })
    .limit(OUT_BATCH);

  if (!(due ?? []).length) return out;

  const mapping = await loadMapping(sb, connId, "out");
  const allow = await syncableColumns(sb);
  const token = await readSecret(sb, s(conn.auth_secret_ref) || null);
  const hmac = await readSecret(sb, s(conn.hmac_secret_ref) || null);

  for (const itemRow of due ?? []) {
    const item = itemRow as Record<string, unknown>;
    const attempts = (Number(item.attempts) || 0) + 1;

    const { data: prof } = await sb
      .from("profiles")
      .select(allow.join(","))
      .eq("id", item.user_id as string)
      .maybeSingle();

    // Outbound mapping is source=local column, target=their field name.
    const record: Record<string, unknown> = {};
    const p = (prof ?? {}) as unknown as Record<string, unknown>;
    for (const f of mapping.fields ?? []) {
      const localCol = f.source;
      if (!allow.includes(localCol)) continue;
      record[f.target] = p[localCol] ?? null;
    }
    const externalId = s((item.payload as Body)?.external_id);
    const envelope = {
      id: item.id as string,
      type: s(item.topic),
      external_id: externalId,
      occurred_at: new Date().toISOString(),
      data: record,
    };
    const bodyText = JSON.stringify(envelope);

    // Written first, deliberately — see the note above.
    await sb.from("sync_outbound_correlations").insert({
      connection_id: connId,
      external_id: externalId,
      field_hash: await sha256Hex(bodyText),
    });

    const ts = Math.floor(Date.now() / 1000);
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "webhook-id": item.id as string,
      "webhook-timestamp": String(ts),
      "User-Agent": "Uniklife-Sync/1.0",
    };
    if (hmac) {
      headers["webhook-signature"] = `v1,${await hmacSha256Hex(hmac, `${item.id}.${ts}.${bodyText}`)}`;
    }
    if (token) headers["Authorization"] = `Bearer ${token}`;

    let status = 0;
    let err: string | null = null;
    try {
      const pushPath = s(conn.push_path) || "/users/sync";
      const res = await fetch(target.replace(/\/$/, "") + pushPath, {
        method: "POST",
        headers,
        body: bodyText,
        signal: AbortSignal.timeout(10000),
      });
      status = res.status;
      if (!res.ok) err = `HTTP ${res.status}`;
    } catch (e) {
      err = e instanceof Error ? e.message : "request failed";
    }

    if (!err) {
      await sb.from("sync_outbound_queue")
        .update({ status: "sent", attempts, response_status: status, sent_at: new Date().toISOString(), error: null })
        .eq("id", item.id as string);
      await sb.from("sync_identity_links")
        .update({ last_pushed_at: new Date().toISOString() })
        .eq("connection_id", connId)
        .eq("external_id", externalId);
      out.sent++;
      continue;
    }

    /* Terminal at the limit, and terminal means terminal: status 'dead' is
       excluded from the due index, so it stops being retried. The existing
       webhook_deliveries path gets this wrong — it gives up but leaves the row
       selectable, so exhausted deliveries are retried forever. */
    if (attempts >= OUT_MAX_ATTEMPTS) {
      await sb.from("sync_outbound_queue")
        .update({ status: "dead", attempts, response_status: status, error: err })
        .eq("id", item.id as string);
      await sb.from("sync_dead_letters").insert({
        connection_id: connId,
        direction: "out",
        payload: envelope,
        error: err,
        attempts,
      });
      out.dead++;
      continue;
    }

    // attempts² minutes, matching the dispatcher's shape.
    const delayMs = attempts * attempts * 60_000;
    await sb.from("sync_outbound_queue")
      .update({
        status: "failed",
        attempts,
        response_status: status,
        error: err,
        next_attempt_at: new Date(Date.now() + delayMs).toISOString(),
      })
      .eq("id", item.id as string);
    out.failed++;
  }

  return out;
}

/* ------------------------------ AI suggestion ----------------------------- */

/**
 * Propose a mapping from a real partner payload.
 *
 * The heuristic runs first and always: it is deterministic, costs nothing, and
 * for the field names partners actually use it is usually right. The model is
 * asked only to improve on it, and anything it returns is filtered back
 * through the allowlist — a suggestion is a suggestion, not an authorisation.
 */
async function suggestMapping(
  sample: unknown,
  allowlist: string[],
): Promise<{ mapping: MappingDoc; notes: string[]; source: string }> {
  const flat = flatten(sample);
  const notes: string[] = [];
  const fields: MappingDoc["fields"] = [];

  const WANTS: { target: string; hints: string[]; required?: boolean }[] = [
    { target: "email", hints: ["email", "mail", "emailaddress"], required: true },
    { target: "handle", hints: ["username", "handle", "login", "user_name", "nickname"] },
    { target: "name", hints: ["name", "fullname", "full_name", "displayname", "display_name"] },
    { target: "phone", hints: ["phone", "mobile", "msisdn", "contact_number", "phonenumber"] },
    { target: "uniklife_journey", hints: ["level", "tier", "grade", "stage", "membership", "rank"] },
    { target: "city", hints: ["city", "town", "district"] },
    { target: "company", hints: ["company", "business", "organisation", "organization", "firm"] },
  ];

  for (const want of WANTS) {
    if (!allowlist.includes(want.target)) continue;
    const hit = flat.find((f) => {
      const leaf = f.path.split(".").pop()!.toLowerCase().replace(/[^a-z]/g, "");
      return want.hints.some((h) => leaf === h || leaf.includes(h));
    });
    if (!hit) {
      if (want.required) notes.push(`No field in the sample looks like ${want.target} — map it by hand.`);
      continue;
    }
    fields.push({
      target: want.target,
      source: hit.path,
      required: want.required,
      ...(want.target === "uniklife_journey" ? { value_map: "member_level" } : {}),
    });
  }

  const level = fields.find((f) => f.target === "uniklife_journey");
  if (level) {
    const distinct = [...new Set(flat.filter((f) => f.path === level.source).map((f) => String(f.value)))];
    notes.push(
      `Member level is mapped through the "member_level" value map. Every value the partner ` +
        `can send must be listed there — an unmapped value fails the record rather than ` +
        `defaulting, which is deliberate: silently writing the lowest level is how members ` +
        `get demoted without anyone noticing.` +
        (distinct.length ? ` Seen in this sample: ${distinct.join(", ")}.` : ""),
    );
  }

  return { mapping: { fields }, notes, source: "heuristic" };
}

/** Flatten a payload to leaf paths, so field names can be matched by name. */
function flatten(v: unknown, prefix = "", out: { path: string; value: unknown }[] = []) {
  if (v == null) return out;
  if (Array.isArray(v)) {
    if (v.length) flatten(v[0], `${prefix}[0]`, out);
    return out;
  }
  if (typeof v === "object") {
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      flatten(val, prefix ? `${prefix}.${k}` : k, out);
    }
    return out;
  }
  out.push({ path: prefix, value: v });
  return out;
}
