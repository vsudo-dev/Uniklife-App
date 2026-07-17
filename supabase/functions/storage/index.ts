/* storage — external object storage gateway.
   Actions (POST):
     • get-config           (admin) → current settings with secrets masked
     • save-config {config}  (admin) → upsert settings (blank/masked secrets kept)
     • upload  (multipart)   (auth)  → route file to R2 / Bunny / Supabase by kind
   Secrets live only in `storage_settings` (service-role only) and this function's
   env — never sent to the browser. */

import { createClient } from "npm:@supabase/supabase-js@2";
import { AwsClient } from "npm:aws4fetch@1.0.20";
import { corsHeaders, json, preflight } from "../_shared/cors.ts";
import { hasStaffPermission } from "../_shared/staff.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const MASK = "••••••••";
const isMaskLike = (v: string) => v === MASK || /^•+$/.test(v);
const SECRET_FIELDS = ["r2_secret_access_key", "r2_access_key_id", "bunny_access_key"] as const;
const KINDS = ["image", "gif", "video", "doc"] as const;
type Kind = (typeof KINDS)[number];

const svc = () => createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

async function caller(req: Request) {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  });
  const { data } = await anon.auth.getUser();
  return data.user ?? null;
}


async function loadConfig(): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  const { data, error } = await svc().from("storage_settings").select("*").eq("id", "default").maybeSingle();
  if (error) {
    return {
      ok: false,
      error: error.message.includes("does not exist") || error.code === "42P01"
        ? "storage_settings table is missing — run migration 0009_storage.sql"
        : error.message,
    };
  }
  return { ok: true, data: data ?? {} };
}

function maskConfig(cfg: Record<string, unknown>) {
  const out: Record<string, unknown> = { ...cfg };
  for (const f of SECRET_FIELDS) out[f] = cfg[f] ? MASK : "";
  return out;
}

function sanitizeName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "file";
}

function providerFor(cfg: Record<string, unknown>, kind: Kind): "supabase" | "r2" | "bunny" {
  const v = String(cfg[`route_${kind}`] ?? "supabase");
  return v === "r2" || v === "bunny" ? v : "supabase";
}

async function putR2(cfg: Record<string, unknown>, key: string, body: ArrayBuffer, type: string) {
  const aws = new AwsClient({
    accessKeyId: String(cfg.r2_access_key_id),
    secretAccessKey: String(cfg.r2_secret_access_key),
    region: "auto",
    service: "s3",
  });
  const endpoint = `https://${cfg.r2_account_id}.r2.cloudflarestorage.com/${cfg.r2_bucket}/${key}`;
  const res = await aws.fetch(endpoint, { method: "PUT", body, headers: { "content-type": type } });
  if (!res.ok) throw new Error(`R2 ${res.status}: ${await res.text()}`);
  return `${String(cfg.r2_public_base_url).replace(/\/+$/, "")}/${key}`;
}

async function putBunny(cfg: Record<string, unknown>, key: string, body: ArrayBuffer, type: string) {
  const host = String(cfg.bunny_hostname || "storage.bunnycdn.com");
  const res = await fetch(`https://${host}/${cfg.bunny_storage_zone}/${key}`, {
    method: "PUT",
    headers: { AccessKey: String(cfg.bunny_access_key), "content-type": type },
    body,
  });
  if (!res.ok) throw new Error(`Bunny ${res.status}: ${await res.text()}`);
  return `${String(cfg.bunny_pull_zone_url).replace(/\/+$/, "")}/${key}`;
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const user = await caller(req);
  if (!user) return json({ error: "Not authenticated" }, 401);

  const contentType = req.headers.get("content-type") ?? "";

  // ---- Upload (multipart) --------------------------------------------------
  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "`file` is required" }, 400);
    const kind = (String(form.get("kind") ?? "image") as Kind);
    if (!KINDS.includes(kind)) return json({ error: `Unknown kind "${kind}"` }, 400);
    const service = sanitizeName(String(form.get("service") ?? "uploads"));

    const loaded = await loadConfig();
    if (!loaded.ok) return json({ error: loaded.error }, 500);
    const cfg = loaded.data;
    const provider = providerFor(cfg, kind);
    const key = `${service}/${crypto.randomUUID()}-${sanitizeName(file.name)}`;
    const buf = await file.arrayBuffer();

    try {
      let url: string;
      if (provider === "r2") {
        if (!cfg.r2_account_id || !cfg.r2_bucket || !cfg.r2_public_base_url) {
          return json({ error: "Cloudflare R2 is not fully configured" }, 400);
        }
        url = await putR2(cfg, key, buf, file.type || "application/octet-stream");
      } else if (provider === "bunny") {
        if (!cfg.bunny_storage_zone || !cfg.bunny_pull_zone_url) {
          return json({ error: "Bunny storage is not fully configured" }, 400);
        }
        url = await putBunny(cfg, key, buf, file.type || "application/octet-stream");
      } else {
        const { error } = await svc().storage.from("post-media").upload(key, buf, {
          contentType: file.type || "application/octet-stream",
          upsert: true,
        });
        if (error) throw new Error(error.message);
        url = svc().storage.from("post-media").getPublicUrl(key).data.publicUrl;
      }
      return json({ url, provider, key });
    } catch (e) {
      return json({ error: `Upload failed: ${(e as Error).message}` }, 502);
    }
  }

  // ---- Config actions (JSON, admin-only) -----------------------------------
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const action = String(body.action ?? "");

  if (!(await hasStaffPermission(user, "storage.write"))) return json({ error: "Admins only" }, 403);

  if (action === "get-config") {
    const loaded = await loadConfig();
    if (!loaded.ok) return json({ error: loaded.error }, 500);
    return json({ config: maskConfig(loaded.data) });
  }

  if (action === "save-config") {
    const incoming = (body.config ?? {}) as Record<string, unknown>;
    const loaded = await loadConfig();
    if (!loaded.ok) return json({ error: loaded.error }, 500);
    const current = loaded.data;
    const patch: Record<string, unknown> = { id: "default", updated_at: new Date().toISOString() };

    const stringFields = [
      "r2_account_id", "r2_access_key_id", "r2_secret_access_key", "r2_bucket", "r2_public_base_url",
      "bunny_storage_zone", "bunny_access_key", "bunny_hostname", "bunny_pull_zone_url",
    ];
    for (const f of stringFields) {
      const v = incoming[f];
      if (v === undefined) continue;
      // Keep the stored secret when the UI sends the mask placeholder or empty.
      if ((SECRET_FIELDS as readonly string[]).includes(f) && (v === MASK || v === "" || isMaskLike(String(v)))) {
        patch[f] = current[f] ?? null;
      } else {
        patch[f] = v === "" ? null : v;
      }
    }
    for (const k of KINDS) {
      const v = incoming[`route_${k}`];
      if (v === "supabase" || v === "r2" || v === "bunny") patch[`route_${k}`] = v;
    }

    const { error } = await svc().from("storage_settings").upsert(patch, { onConflict: "id" });
    if (error) {
      const msg = error.message.includes("does not exist") || error.code === "42P01"
        ? "storage_settings table is missing — run migration 0009_storage.sql"
        : error.message;
      return json({ error: msg }, 500);
    }
    const after = await loadConfig();
    if (!after.ok) return json({ ok: true, config: maskConfig(patch) });
    return json({ ok: true, config: maskConfig(after.data) });
  }

  return json({ error: `Unknown action "${action}"` }, 400);
});
