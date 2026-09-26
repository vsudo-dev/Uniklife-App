/* storage — external object storage gateway.
   Actions (POST):
     • get-config           (admin) → current settings with secrets masked
     • save-config {config}  (admin) → upsert settings (blank/masked secrets kept)
     • upload  (multipart)   (auth)  → route file to R2 / Bunny / Supabase by kind
     • delete  { urls|keys } (auth)  → remove objects (cost saving when user deletes media)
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

/* Top-level object "folders". Every platform file lands under one of these,
   then a per-user subfolder: `{category}/{userId}/{uuid}-name.ext`. Callers may
   pass an explicit `category` (chat → messages, LMS → lms); otherwise it is
   derived from the media kind. */
const CATEGORIES = ["images", "videos", "files", "messages", "lms"] as const;
type Category = (typeof CATEGORIES)[number];

function categoryFor(kind: Kind, explicit?: string): Category {
  if (explicit && (CATEGORIES as readonly string[]).includes(explicit)) return explicit as Category;
  if (kind === "video") return "videos";
  if (kind === "doc") return "files";
  return "images"; // image | gif
}

const SUPABASE_BUCKETS = [
  "post-media",
  "avatars",
  "covers",
  // Nothing writes to product-media any more — the marketplace went with 0151 —
  // but objects uploaded before that are still sitting in it, and this list is
  // what lets a delete resolve one of those legacy URLs to a real key.
  "product-media",
  "community",
  "certificates",
  "course-content",
  "resources",
] as const;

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

/** Human bytes, so a 402 says "50 MB" and not "52428800". */
function humanBytes(n: number): string {
  if (n >= 1024 ** 3) return `${+(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${Math.round(n / 1024 ** 2)} MB`;
  return `${Math.round(n / 1024)} KB`;
}

type Allowance = { allowed: boolean; message: string; limit?: number | null; used?: number | null };

/**
 * Enforce `upload.max_bytes` (this file) and `storage.bytes` (the running total)
 * for the uploading user.
 *
 * Both come from `storage_allowance()`, which resolves them the same way every
 * other entitlement is resolved — plan ∩ global flag ∩ per-user override. The
 * running total is then charged through consume_entitlement so it accumulates
 * in subscription_usage like any other metered feature.
 *
 * Reachability failures allow the upload. A storage gateway that starts
 * rejecting files because the meter is unreachable is a worse outage than an
 * unmetered upload, and the numbers reconcile on the next successful call.
 */
async function checkStorageAllowance(userId: string, size: number): Promise<Allowance> {
  const open: Allowance = { allowed: true, message: "" };
  try {
    const sb = svc();
    const { data, error } = await sb.rpc("storage_allowance", { p_user_id: userId });
    if (error || !data) return open;

    const bag = data as Record<string, { enabled?: boolean; limit?: number | null; used?: number | null }>;
    const mode = (data as Record<string, unknown>).mode;
    if (mode === "off") return open;

    const perFile = bag.per_file ?? {};
    const total = bag.total ?? {};
    const hard = mode === "hard";

    const perFileLimit = perFile.limit == null ? null : Number(perFile.limit);
    if (hard && perFileLimit != null && perFileLimit >= 0 && size > perFileLimit) {
      return {
        allowed: false,
        limit: perFileLimit,
        used: size,
        message: `This file is ${humanBytes(size)}. Your plan allows ${humanBytes(perFileLimit)} per upload.`,
      };
    }

    const totalLimit = total.limit == null ? null : Number(total.limit);
    const used = Number(total.used ?? 0);
    if (hard && totalLimit != null && totalLimit >= 0 && used + size > totalLimit) {
      return {
        allowed: false,
        limit: totalLimit,
        used,
        message: `You've used ${humanBytes(used)} of your ${humanBytes(totalLimit)} storage. Free up space or upgrade.`,
      };
    }

    // Charge the bytes. p_force meters the end user even though this runs as
    // service_role, which consume_entitlement would otherwise waive.
    await sb.rpc("consume_entitlement", {
      p_feature: "storage.bytes",
      p_amount: size,
      p_user_id: userId,
      p_force: true,
    });
    return open;
  } catch {
    return open;
  }
}

async function loadConfig(): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  const { data, error } = await svc().from("storage_settings").select("*").eq("id", "default").maybeSingle();
  if (error) {
    return {
      ok: false,
      error: error.message.includes("does not exist") || error.code === "42P01"
        ? "storage_settings table is missing — run migration 0011_storage.sql"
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

/* ---------------------------------------------------------------------------
   What may actually be uploaded.

   Until the 2026-09-22 production-readiness pass this gateway checked who was
   asking and how big the file was, and nothing else. The declared `kind` was
   never compared against the file, no extension or media type was checked, and
   `file.type` — a string the client chooses — was written straight through as
   the object's stored Content-Type. So any signed-in member could PUT an
   `.html` file with `Content-Type: text/html` and have the media domain serve
   it back as a live page under the platform's own brand. Nothing in the app
   does that; the browser file pickers only offer real media. But the pickers
   are the client, and the client is not a control.

   The rules below are the server's copy of what `src/lib/media-upload.ts`
   already tells the browser, so nothing a real user can do through the UI is
   newly rejected. Three things happen here that the client cannot do for us:

     · the extension is taken from THIS table, not from the uploaded filename,
     · the stored Content-Type is the one we picked, never the one sent, and
     · formats with a reliable signature are sniffed, so a renamed executable
       does not become a `.jpg` just because it says so.
--------------------------------------------------------------------------- */

type MediaRule = { ext: string; sniff?: (b: Uint8Array) => boolean };

const startsWith = (b: Uint8Array, sig: number[], at = 0) =>
  b.length >= at + sig.length && sig.every((v, i) => b[at + i] === v);

const ascii = (b: Uint8Array, s: string, at = 0) =>
  startsWith(b, [...s].map((c) => c.charCodeAt(0)), at);

/* ISO base media (mp4/mov/m4v/3gp) all carry "ftyp" at byte 4. */
const isIsoBmff = (b: Uint8Array) => ascii(b, "ftyp", 4);

const ALLOWED: Record<Kind, Record<string, MediaRule>> = {
  image: {
    "image/jpeg": { ext: "jpg", sniff: (b) => startsWith(b, [0xff, 0xd8, 0xff]) },
    "image/png": { ext: "png", sniff: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47]) },
    "image/webp": { ext: "webp", sniff: (b) => ascii(b, "RIFF") && ascii(b, "WEBP", 8) },
    "image/avif": { ext: "avif", sniff: isIsoBmff },
    /* HEIC/HEIF come off iPhones; also ISO base media. */
    "image/heic": { ext: "heic", sniff: isIsoBmff },
    "image/heif": { ext: "heif", sniff: isIsoBmff },
    /* SVG is markup, so it is deliberately NOT sniffed by signature. It stays
       allowed because logo and brand uploads use it and it renders safely
       inside an <img>; the media domain is a separate, cookie-less origin, so
       opening one directly cannot reach a session. */
    "image/svg+xml": { ext: "svg" },
  },
  gif: {
    "image/gif": { ext: "gif", sniff: (b) => ascii(b, "GIF8") },
  },
  video: {
    "video/mp4": { ext: "mp4", sniff: isIsoBmff },
    "video/quicktime": { ext: "mov", sniff: isIsoBmff },
    "video/x-m4v": { ext: "m4v", sniff: isIsoBmff },
    "video/3gpp": { ext: "3gp", sniff: isIsoBmff },
    "video/webm": { ext: "webm", sniff: (b) => startsWith(b, [0x1a, 0x45, 0xdf, 0xa3]) },
  },
  doc: {
    "application/pdf": { ext: "pdf", sniff: (b) => ascii(b, "%PDF-") },
    /* The OOXML family is a zip container — "PK\x03\x04". The legacy .doc/.xls
       /.ppt family is an OLE compound file. Both are checked by container, not
       by part, which is as far as a gateway should reasonably go. */
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      { ext: "docx", sniff: (b) => ascii(b, "PK") },
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      { ext: "xlsx", sniff: (b) => ascii(b, "PK") },
    "application/vnd.openxmlformats-officedocument.presentationml.presentation":
      { ext: "pptx", sniff: (b) => ascii(b, "PK") },
    "application/msword": { ext: "doc" },
    "application/vnd.ms-excel": { ext: "xls" },
    "application/vnd.ms-powerpoint": { ext: "ppt" },
    "text/csv": { ext: "csv" },
    "text/plain": { ext: "txt" },
    "text/markdown": { ext: "md" },
  },
};

/* Office files routinely arrive with an empty or wrong `type` (Windows does
   this), so a small extension fallback keeps real uploads working. It maps to
   the SAME table above — it does not widen what is accepted. */
const EXT_FALLBACK: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
  avif: "image/avif", heic: "image/heic", heif: "image/heif", svg: "image/svg+xml",
  gif: "image/gif",
  mp4: "video/mp4", mov: "video/quicktime", m4v: "video/x-m4v", "3gp": "video/3gpp",
  webm: "video/webm",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint",
  csv: "text/csv", txt: "text/plain", md: "text/markdown",
};

type Verdict =
  | { ok: true; contentType: string; ext: string }
  | { ok: false; error: string };

/**
 * Decides whether `file` may be stored under `kind`, and on what terms.
 *
 * `head` is the first few bytes of the body — enough for every signature in
 * the table, and cheap to take from the buffer we already have to read.
 */
function vetUpload(kind: Kind, file: File, head: Uint8Array): Verdict {
  const table = ALLOWED[kind];
  const ext = (file.name.split(".").pop() ?? "").toLowerCase();

  let mime = (file.type || "").toLowerCase().split(";")[0].trim();
  if (!table[mime] && EXT_FALLBACK[ext]) mime = EXT_FALLBACK[ext];

  const rule = table[mime];
  if (!rule) {
    return {
      ok: false,
      error: `This kind of file can't be uploaded here (${file.type || ext || "unknown type"}).`,
    };
  }

  if (rule.sniff && !rule.sniff(head)) {
    return {
      ok: false,
      error: "That file's contents don't match its type. Re-save it and try again.",
    };
  }

  return { ok: true, contentType: mime, ext: rule.ext };
}

/**
 * `{uuid}-{safe-stem}.{ext}` with the extension the server chose.
 *
 * Every dot is stripped out of the stem, so the stored key carries exactly one
 * extension and it is ours. Without that, `shell.php.jpg` keeps both and
 * `../../etc/passwd` keeps its dots — neither can traverse (the key is always
 * `{category}/{id}/{uuid}-…` and sanitizeName drops slashes), but a name with
 * two extensions is the sort of thing that goes wrong later, on whatever
 * serves it next.
 */
function storedName(original: string, ext: string) {
  const stem =
    sanitizeName(original.replace(/\.[^.]*$/, "").replace(/\./g, "-")).slice(0, 60) || "file";
  return `${crypto.randomUUID()}-${stem}.${ext}`;
}

function r2Ready(cfg: Record<string, unknown>): boolean {
  return Boolean(
    cfg.r2_account_id && cfg.r2_bucket && cfg.r2_public_base_url &&
    cfg.r2_access_key_id && cfg.r2_secret_access_key,
  );
}

/* Private R2 is ready only when the S3 credentials exist AND a dedicated
   private bucket (no public access) is configured. Until then, private
   content stays on Supabase private storage. */
function privateReady(cfg: Record<string, unknown>): boolean {
  return Boolean(
    cfg.r2_account_id && cfg.r2_access_key_id && cfg.r2_secret_access_key &&
    cfg.r2_private_bucket,
  );
}

function r2Client(cfg: Record<string, unknown>): AwsClient {
  return new AwsClient({
    accessKeyId: String(cfg.r2_access_key_id),
    secretAccessKey: String(cfg.r2_secret_access_key),
    region: "auto",
    service: "s3",
  });
}

function r2Endpoint(cfg: Record<string, unknown>, bucket: string, key: string): string {
  return `https://${cfg.r2_account_id}.r2.cloudflarestorage.com/${bucket}/${encodeURI(key)}`;
}

/** Make a configured base URL absolute + trailing-slash-free. A bare host typed
    into admin ("storage.unikbiz.com") produced <img> src values that the browser
    resolved RELATIVE to the page → broken images. Always emit "https://host". */
function normalizeBaseUrl(v: unknown): string {
  let out = String(v ?? "").trim().replace(/\/+$/, "");
  if (!out) return "";
  if (!/^https?:\/\//i.test(out)) out = `https://${out}`;
  return out;
}

/** PUT bytes to any R2 bucket (no public URL returned — caller keeps the key). */
async function r2PutTo(cfg: Record<string, unknown>, bucket: string, key: string, body: ArrayBuffer, type: string) {
  const res = await r2Client(cfg).fetch(r2Endpoint(cfg, bucket, key), {
    method: "PUT",
    body,
    headers: { "content-type": type },
  });
  if (!res.ok) throw new Error(`R2 PUT ${res.status}: ${await res.text()}`);
}

async function r2DeleteFrom(cfg: Record<string, unknown>, bucket: string, key: string) {
  const res = await r2Client(cfg).fetch(r2Endpoint(cfg, bucket, key), { method: "DELETE" });
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${res.status}: ${await res.text()}`);
}

/** Presigned GET URL for a private object — signature travels in the query
    string (signQuery), valid for `expiresIn` seconds. */
async function r2SignGet(cfg: Record<string, unknown>, bucket: string, key: string, expiresIn = 600): Promise<string> {
  const url = `${r2Endpoint(cfg, bucket, key)}?X-Amz-Expires=${expiresIn}`;
  const signed = await r2Client(cfg).sign(url, { method: "GET", aws: { signQuery: true } });
  return signed.url;
}

/* Bunny/Supabase are no longer upload targets (R2-only policy). The delete side
   below still handles Bunny objects created before the policy, via deleteBunny. */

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
  return `${normalizeBaseUrl(cfg.r2_public_base_url)}/${key}`;
}

async function deleteR2(cfg: Record<string, unknown>, key: string) {
  if (!cfg.r2_account_id || !cfg.r2_bucket || !cfg.r2_access_key_id || !cfg.r2_secret_access_key) {
    throw new Error("R2 not configured");
  }
  const aws = new AwsClient({
    accessKeyId: String(cfg.r2_access_key_id),
    secretAccessKey: String(cfg.r2_secret_access_key),
    region: "auto",
    service: "s3",
  });
  const endpoint = `https://${cfg.r2_account_id}.r2.cloudflarestorage.com/${cfg.r2_bucket}/${key}`;
  const res = await aws.fetch(endpoint, { method: "DELETE" });
  // 404 = already gone (treat as success for cost-saving cleanup)
  if (!res.ok && res.status !== 404) throw new Error(`R2 DELETE ${res.status}: ${await res.text()}`);
}

async function deleteBunny(cfg: Record<string, unknown>, key: string) {
  if (!cfg.bunny_storage_zone || !cfg.bunny_access_key) {
    throw new Error("Bunny not configured");
  }
  const host = String(cfg.bunny_hostname || "storage.bunnycdn.com");
  const res = await fetch(`https://${host}/${cfg.bunny_storage_zone}/${key}`, {
    method: "DELETE",
    headers: { AccessKey: String(cfg.bunny_access_key) },
  });
  if (!res.ok && res.status !== 404) throw new Error(`Bunny DELETE ${res.status}: ${await res.text()}`);
}

async function deleteSupabaseObject(bucket: string, path: string) {
  const { error } = await svc().storage.from(bucket).remove([path]);
  if (error) throw new Error(error.message);
}

/** Resolve object key + provider hints from a public URL. */
function resolveFromUrl(
  url: string,
  cfg: Record<string, unknown>,
): Array<{ provider: "r2" | "bunny" | "supabase"; key: string; bucket?: string }> {
  const out: Array<{ provider: "r2" | "bunny" | "supabase"; key: string; bucket?: string }> = [];
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return out;
  }

  // Supabase storage public/sign URL
  const sbMatch = parsed.pathname.match(
    /\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+)/,
  );
  if (sbMatch) {
    out.push({
      provider: "supabase",
      bucket: decodeURIComponent(sbMatch[1]),
      key: decodeURIComponent(sbMatch[2]),
    });
  }

  const r2Base = normalizeBaseUrl(cfg.r2_public_base_url);
  if (r2Base) {
    try {
      const base = new URL(r2Base);
      if (parsed.origin === base.origin && parsed.pathname.startsWith(base.pathname === "/" ? "/" : base.pathname)) {
        let key = parsed.pathname.slice(base.pathname === "/" ? 1 : base.pathname.length);
        key = key.replace(/^\//, "");
        if (key) out.push({ provider: "r2", key: decodeURIComponent(key) });
      }
    } catch {
      /* ignore */
    }
  }

  const bunnyBase = normalizeBaseUrl(cfg.bunny_pull_zone_url);
  if (bunnyBase) {
    try {
      const base = new URL(bunnyBase);
      if (parsed.origin === base.origin) {
        let key = parsed.pathname.replace(/^\//, "");
        if (key) out.push({ provider: "bunny", key: decodeURIComponent(key) });
      }
    } catch {
      /* ignore */
    }
  }

  // If nothing matched known CDNs, still try common Supabase buckets with full path tail
  if (out.length === 0) {
    const tail = parsed.pathname.replace(/^\//, "");
    if (tail && !tail.includes("..")) {
      for (const bucket of SUPABASE_BUCKETS) {
        if (tail.startsWith(`${bucket}/`)) {
          out.push({ provider: "supabase", bucket, key: tail.slice(bucket.length + 1) });
        }
      }
      // Gateway uploads land in post-media with key like avatars/uuid-file.jpg
      if (tail.includes("/")) {
        out.push({ provider: "supabase", bucket: "post-media", key: tail });
      }
    }
  }

  return out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Gate for reading/deleting a private Locker object. Mirrors the DB's
    `locker_unlocked()`: the caller must own the business the file belongs to
    AND hold an unexpired unlock session — so a signed URL is unmintable while
    the locker is locked. The business is taken from the object key itself
    (`{category}/{businessId}/…`, the same "path starts with businessId" gate
    the Supabase storage policies use), which bounds access to buckets the
    caller owns and also lets them clean up an orphaned just-uploaded object. */
async function authorizePrivatePath(userId: string, storedPath: string): Promise<boolean> {
  const key = storedPath.startsWith("r2:") ? storedPath.slice(3) : storedPath;
  const businessId = key.split("/")[1] ?? "";
  if (!UUID_RE.test(businessId)) return false;

  const db = svc();

  // Owner check (mirrors owns_business()).
  const { data: biz } = await db
    .from("businesses")
    .select("owner_id")
    .eq("id", businessId)
    .maybeSingle();
  if (!biz || (biz as { owner_id?: string }).owner_id !== userId) return false;

  // Active unlock session (mirrors locker_unlocked()'s session requirement).
  const { data: sess } = await db
    .from("locker_sessions")
    .select("unlocked_until")
    .eq("business_id", businessId)
    .eq("user_id", userId)
    .maybeSingle();
  const until = (sess as { unlocked_until?: string } | null)?.unlocked_until;
  return Boolean(until && new Date(until).getTime() > Date.now());
}

/** User may delete if they own the URL in DB, path includes their id, or staff. */
async function authorizeDelete(
  userId: string,
  url: string,
  isStaff: boolean,
): Promise<boolean> {
  if (isStaff) return true;
  // Upload paths often embed the auth uid
  if (url.includes(userId)) return true;

  const db = svc();

  const { data: prof } = await db
    .from("profiles")
    .select("avatar_url, cover_url")
    .eq("id", userId)
    .maybeSingle();
  if (prof && (prof.avatar_url === url || prof.cover_url === url)) return true;

  const { data: bizRows } = await db
    .from("businesses")
    .select("logo_url, cover_url")
    .eq("owner_id", userId)
    .limit(25);
  if ((bizRows ?? []).some((b) => b.logo_url === url || b.cover_url === url)) return true;

  // Own posts' media
  const { data: ownPosts } = await db.from("posts").select("id").eq("author_id", userId).limit(500);
  const postIds = (ownPosts ?? []).map((p) => p.id as string);
  if (postIds.length) {
    const { data: media } = await db
      .from("post_media")
      .select("id")
      .eq("url", url)
      .in("post_id", postIds)
      .limit(1);
    if (media && media.length > 0) return true;
  }

  try {
    const { data: comRows } = await db
      .from("communities")
      .select("avatar_url, cover_url")
      .eq("owner_id", userId)
      .limit(25);
    if ((comRows ?? []).some((c) => c.avatar_url === url || c.cover_url === url)) return true;
  } catch {
    /* owner_id may not exist */
  }

  // Client often nulls DB then purges — allow if no other user still references the URL
  const { data: otherProf } = await db
    .from("profiles")
    .select("id")
    .neq("id", userId)
    .or(`avatar_url.eq.${encodeURIComponent(url)},cover_url.eq.${encodeURIComponent(url)}`)
    .limit(1);
  // Fallback simple scan is expensive; use eq filters separately
  const { data: hitAv } = await db.from("profiles").select("id").eq("avatar_url", url).neq("id", userId).limit(1);
  const { data: hitCv } = await db.from("profiles").select("id").eq("cover_url", url).neq("id", userId).limit(1);
  if ((hitAv && hitAv.length) || (hitCv && hitCv.length)) return false;

  const { data: foreignMedia } = await db.from("post_media").select("post_id, url").eq("url", url).limit(5);
  if (foreignMedia?.length) {
    const ids = foreignMedia.map((m) => m.post_id as string);
    const { data: authors } = await db.from("posts").select("id, author_id").in("id", ids);
    if ((authors ?? []).some((a) => a.author_id !== userId)) return false;
  }

  // Deny if the object is referenced by ANOTHER user's business, community, or
  // catalogue photo. Without this, the default-allow below let any authenticated
  // user delete arbitrary media they don't own (destructive IDOR). Uses eq()
  // filters (parameterized) — never interpolates the URL into an or() string.
  const referencedByOther = async (): Promise<boolean> => {
    try {
      for (const col of ["logo_url", "cover_url"] as const) {
        const { data } = await db.from("businesses").select("owner_id").eq(col, url).limit(10);
        if ((data ?? []).some((b) => (b as { owner_id: string | null }).owner_id !== userId)) return true;
      }
    } catch { /* table/column may differ */ }
    try {
      for (const col of ["avatar_url", "cover_url"] as const) {
        const { data } = await db.from("communities").select("owner_id").eq(col, url).limit(10);
        if ((data ?? []).some((c) => (c as { owner_id: string | null }).owner_id !== userId)) return true;
      }
    } catch { /* owner_id may not exist */ }
    try {
      /* This walked product_media → products → businesses until 0151 dropped
         the marketplace. Catalogue items (0153) hold their photo URLs in a
         text[] on the row itself and already carry business_id, so the same
         guard is now one query instead of three. */
      const { data: items } = await db
        .from("catalogue_items")
        .select("business_id")
        .contains("images", [url])
        .limit(10);
      const bizIds = [
        ...new Set((items ?? []).map((i) => (i as { business_id: string }).business_id).filter(Boolean)),
      ];
      if (bizIds.length) {
        const owners = (await db.from("businesses").select("owner_id").in("id", bizIds)).data ?? [];
        // Referenced by a catalogue photo not provably owned by the caller → deny.
        if (owners.some((b) => (b as { owner_id: string | null }).owner_id !== userId)) return true;
      }
    } catch { /* ignore */ }
    return false;
  };
  if (await referencedByOther()) return false;

  void otherProf;
  // Orphan or just-cleared own media
  return true;
}

async function deleteOneUrl(
  url: string,
  cfg: Record<string, unknown>,
): Promise<{ ok: boolean; error?: string; provider?: string }> {
  const targets = resolveFromUrl(url, cfg);
  if (targets.length === 0) {
    return { ok: false, error: "Could not resolve storage key from URL" };
  }

  const errors: string[] = [];
  let anyOk = false;

  for (const t of targets) {
    try {
      if (t.provider === "r2") {
        await deleteR2(cfg, t.key);
        anyOk = true;
      } else if (t.provider === "bunny") {
        await deleteBunny(cfg, t.key);
        anyOk = true;
      } else {
        const bucket = t.bucket || "post-media";
        await deleteSupabaseObject(bucket, t.key);
        anyOk = true;
        // Also try post-media if path was under another prefix convention
        if (bucket !== "post-media") {
          try {
            await deleteSupabaseObject("post-media", t.key);
          } catch {
            /* ignore */
          }
        }
      }
    } catch (e) {
      errors.push(`${t.provider}: ${(e as Error).message}`);
    }
  }

  // Aggressive fallback: try all providers with path tail as key
  if (!anyOk) {
    try {
      const path = new URL(url).pathname.replace(/^\//, "");
      if (path) {
        try {
          await deleteR2(cfg, path);
          anyOk = true;
        } catch {
          /* */
        }
        try {
          await deleteBunny(cfg, path);
          anyOk = true;
        } catch {
          /* */
        }
        for (const bucket of SUPABASE_BUCKETS) {
          try {
            await deleteSupabaseObject(bucket, path);
            anyOk = true;
          } catch {
            /* */
          }
        }
      }
    } catch {
      /* */
    }
  }

  if (anyOk) return { ok: true, provider: targets[0]?.provider };
  return { ok: false, error: errors.join("; ") || "Delete failed" };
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
    // `category` is the top-level folder, `user.id` the per-user subfolder.
    const category = categoryFor(kind, String(form.get("category") ?? ""));

    // ---- Plan limits ------------------------------------------------------
    // `upload.max_bytes` and `storage.bytes` are the only entitlements whose
    // input lives out here rather than in a table, so this is the one place
    // that can enforce them. Checked before the body is read into memory —
    // buffering a 500 MB upload only to reject it would be the expensive way
    // to say no.
    const quota = await checkStorageAllowance(user.id, file.size);
    if (!quota.allowed) {
      return json({ error: quota.message, upgrade_required: true, limit: quota.limit, used: quota.used }, 402);
    }

    const buf = await file.arrayBuffer();

    // ---- What it actually is ----------------------------------------------
    // Runs after the quota check (which is cheaper and needs no body) and
    // before anything is written. See vetUpload() for why the client's own
    // `file.type` is not trusted past this line.
    const vet = vetUpload(kind, file, new Uint8Array(buf.slice(0, 16)));
    if (!vet.ok) return json({ error: vet.error }, 415);

    const loaded = await loadConfig();
    if (!loaded.ok) return json({ error: loaded.error }, 500);
    const cfg = loaded.data;

    // ---- Private upload (Locker) → private R2 bucket, no public URL --------
    // Business-scoped key (locker files belong to the business, not one user).
    // Returns just the key; the caller stores it as `r2:<key>` and reads it
    // back through the authorized `sign-get` action. Falls back to Supabase
    // (via the `fallback` flag) until a private bucket + keys are configured.
    if (String(form.get("visibility") ?? "public") === "private") {
      if (!privateReady(cfg)) return json({ error: "Private storage not configured", fallback: true }, 400);
      const scope = sanitizeName(String(form.get("scope") ?? user.id));
      const privKey = `${category}/${scope}/${storedName(file.name, vet.ext)}`;
      try {
        await r2PutTo(cfg, String(cfg.r2_private_bucket), privKey, buf, vet.contentType);
        return json({ key: privKey, provider: "r2-private" });
      } catch (e) {
        return json({ error: `Upload failed: ${(e as Error).message}` }, 502);
      }
    }

    // R2-only policy: every public upload goes to Cloudflare R2. There is NO
    // Supabase/Bunny fallback for uploads — if R2 isn't fully configured we fail
    // loudly (400) rather than silently landing files in another provider. The
    // `route_*` admin settings and Bunny remain only for the delete/cleanup side
    // below, which must still resolve objects created before this policy.
    if (!r2Ready(cfg)) {
      return json({ error: "Cloudflare R2 is not fully configured" }, 400);
    }
    const key = `${category}/${user.id}/${storedName(file.name, vet.ext)}`;

    try {
      const url = await putR2(cfg, key, buf, vet.contentType);
      return json({ url, provider: "r2", key });
    } catch (e) {
      return json({ error: `Upload failed: ${(e as Error).message}` }, 502);
    }
  }

  // ---- JSON actions --------------------------------------------------------
  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const action = String(body.action ?? "");

  /* ---- Drain orphaned media (media_gc_queue) -------------------------------
   *
   * Deletes R2 objects that no row references any more — currently the media of
   * conversations whose last participant deleted them.
   *
   * This exists because the per-URL check in authorizeDelete() cannot express it:
   * that check permits a URL only if it embeds the caller's own uid or belongs to
   * a row they own, so a user could never purge the media the OTHER person
   * uploaded to a shared thread. Here the queue row IS the authorisation — it was
   * written by delete_conversation_for_me() only after the thread became
   * unreachable — so the service role deletes it without asking who uploaded it.
   *
   * Any signed-in user may trigger a drain: it can only remove what the database
   * has already declared orphaned, and the work is idempotent. Rows are cleared
   * only after R2 confirms, so a failure is retried on the next drain rather than
   * leaking the object forever. media_gc_claim() bumps `attempts` as it hands out
   * the batch, so two concurrent drains cannot fight over the same URL and a URL
   * that keeps failing stops being retried after 5 tries.
   */
  if (action === "gc") {
    const limit = Math.min(Math.max(Math.floor(Number(body.limit ?? 40)) || 40, 1), 100);
    const db = svc();

    const { data: claimed, error: claimErr } = await db.rpc("media_gc_claim", { p_limit: limit });
    if (claimErr) return json({ error: claimErr.message }, 500);

    const urls = ((claimed ?? []) as unknown[])
      .map((u) => String(u ?? "").trim())
      .filter((u) => u.startsWith("http://") || u.startsWith("https://"));
    if (urls.length === 0) return json({ ok: true, deleted: 0, remaining: 0 });

    const loaded = await loadConfig();
    if (!loaded.ok) return json({ error: loaded.error }, 500);
    const cfg = loaded.data;

    const done: string[] = [];
    const failed: { url: string; error: string }[] = [];
    const BATCH = 10;
    for (let i = 0; i < urls.length; i += BATCH) {
      const results = await Promise.all(
        urls.slice(i, i + BATCH).map(async (url) => {
          try {
            const r = await deleteOneUrl(url, cfg);
            return { url, ok: r.ok, error: r.error };
          } catch (e) {
            return { url, ok: false, error: (e as Error).message };
          }
        }),
      );
      for (const r of results) {
        if (r.ok) done.push(r.url);
        else failed.push({ url: r.url, error: r.error || "Delete failed" });
      }
    }

    // Clear only what R2 actually removed. Failures keep their row (with the
    // error recorded) so the next drain picks them up again.
    if (done.length) await db.rpc("media_gc_done", { p_urls: done, p_error: null });
    if (failed.length) {
      await db.rpc("media_gc_done", {
        p_urls: failed.map((f) => f.url),
        p_error: failed[0].error,
      });
    }

    const { count } = await db
      .from("media_gc_queue")
      .select("url", { count: "exact", head: true });

    return json({ ok: true, deleted: done.length, failed: failed.length, remaining: count ?? 0 });
  }

  // ---- Presigned GET for a private Locker object ---------------------------
  if (action === "sign-get") {
    const path = String(body.path ?? "");
    if (!path.startsWith("r2:")) return json({ error: "Not an R2 private path" }, 400);
    const expiresIn = Math.min(Math.max(Math.floor(Number(body.expiresIn ?? 600)) || 600, 30), 3600);
    const loaded = await loadConfig();
    if (!loaded.ok) return json({ error: loaded.error }, 500);
    const cfg = loaded.data;
    if (!privateReady(cfg)) return json({ error: "Private storage not configured" }, 400);
    if (!(await authorizePrivatePath(user.id, path))) {
      return json({ error: "Locker is locked or not authorized" }, 403);
    }
    try {
      const url = await r2SignGet(cfg, String(cfg.r2_private_bucket), path.slice(3), expiresIn);
      return json({ url });
    } catch (e) {
      return json({ error: `Sign failed: ${(e as Error).message}` }, 502);
    }
  }

  // ---- Delete a private Locker object --------------------------------------
  if (action === "delete-private") {
    const path = String(body.path ?? "");
    if (!path.startsWith("r2:")) return json({ error: "Not an R2 private path" }, 400);
    const loaded = await loadConfig();
    if (!loaded.ok) return json({ error: loaded.error }, 500);
    const cfg = loaded.data;
    if (!privateReady(cfg)) return json({ error: "Private storage not configured" }, 400);
    if (!(await authorizePrivatePath(user.id, path))) {
      return json({ error: "Locker is locked or not authorized" }, 403);
    }
    try {
      await r2DeleteFrom(cfg, String(cfg.r2_private_bucket), path.slice(3));
      return json({ ok: true });
    } catch (e) {
      return json({ error: `Delete failed: ${(e as Error).message}` }, 502);
    }
  }

  // ---- Delete media (authenticated users — own media / orphans) ------------
  if (action === "delete") {
    const urlsRaw = body.urls ?? body.url;
    const urls = (Array.isArray(urlsRaw) ? urlsRaw : [urlsRaw])
      .map((u) => String(u ?? "").trim())
      .filter((u) => u.startsWith("http://") || u.startsWith("https://"));

    if (urls.length === 0) return json({ error: "urls required" }, 400);
    if (urls.length > 40) return json({ error: "Max 40 URLs per request" }, 400);

    const loaded = await loadConfig();
    if (!loaded.ok) return json({ error: loaded.error }, 500);
    const cfg = loaded.data;
    const isStaff = await hasStaffPermission(user, "storage.write");

    let deleted = 0;
    const results: Array<{ url: string; ok: boolean; error?: string }> = [];
    const errors: string[] = [];

    // Each URL's authorize+delete is independent — run them concurrently in
    // small batches (sequential processing was up to ~8 round-trips × 40 URLs
    // of serial latency per request).
    const BATCH = 10;
    async function processOne(url: string): Promise<{ url: string; ok: boolean; error?: string }> {
      try {
        const allowed = await authorizeDelete(user.id, url, isStaff);
        if (!allowed) return { url, ok: false, error: "Not allowed" };
        const r = await deleteOneUrl(url, cfg);
        return r.ok ? { url, ok: true } : { url, ok: false, error: r.error || "Delete failed" };
      } catch (e) {
        return { url, ok: false, error: (e as Error).message };
      }
    }
    for (let i = 0; i < urls.length; i += BATCH) {
      const batch = await Promise.all(urls.slice(i, i + BATCH).map(processOne));
      for (const r of batch) {
        results.push(r);
        if (r.ok) deleted += 1;
        else if (r.error) errors.push(r.error === "Not allowed" ? `Not allowed: ${r.url.slice(0, 80)}` : r.error);
      }
    }

    return json({ ok: true, deleted, results, errors });
  }

  // ---- Config actions (JSON, admin-only) -----------------------------------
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
      "r2_account_id", "r2_access_key_id", "r2_secret_access_key", "r2_bucket",
      "r2_public_base_url", "r2_private_base_url", "r2_private_bucket",
      "bunny_storage_zone", "bunny_access_key", "bunny_hostname", "bunny_pull_zone_url",
    ];
    // These hold a URL base; a bare host must be promoted to https:// so it
    // never lands in the DB (and then in <img src>) without a scheme.
    const urlFields = new Set(["r2_public_base_url", "r2_private_base_url", "bunny_pull_zone_url"]);
    for (const f of stringFields) {
      const v = incoming[f];
      if (v === undefined) continue;
      if ((SECRET_FIELDS as readonly string[]).includes(f) && (v === MASK || v === "" || isMaskLike(String(v)))) {
        patch[f] = current[f] ?? null;
      } else if (v === "") {
        patch[f] = null;
      } else if (urlFields.has(f)) {
        patch[f] = normalizeBaseUrl(v);
      } else {
        patch[f] = String(v).trim();
      }
    }
    for (const k of KINDS) {
      const v = incoming[`route_${k}`];
      if (v === "supabase" || v === "r2" || v === "bunny") patch[`route_${k}`] = v;
    }

    const { error } = await svc().from("storage_settings").upsert(patch, { onConflict: "id" });
    if (error) {
      const msg = error.message.includes("does not exist") || error.code === "42P01"
        ? "storage_settings table is missing — run migration 0011_storage.sql"
        : error.message;
      return json({ error: msg }, 500);
    }
    const after = await loadConfig();
    if (!after.ok) return json({ ok: true, config: maskConfig(patch) });
    return json({ ok: true, config: maskConfig(after.data) });
  }

  return json({ error: `Unknown action "${action}"` }, 400);
});
