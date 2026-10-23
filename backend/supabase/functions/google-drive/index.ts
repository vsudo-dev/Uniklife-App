/* google-drive — the only place that ever holds a Google credential.

   POST { action, ... }   Authorization: Bearer <staff session JWT>
   Every action requires the platform permission `drive.manage` (owner / super admin; migration 0286).

   Actions
     status          mode, configured?, connected?, needs_reconnect?, email, picker config, r2 import ready
     auth_url        → { url }  Google consent URL (code flow, offline access, PKCE S256, state bound to the caller)
     callback        { code, state }  finish OAuth; stores the refresh token ENCRYPTED (AES-GCM)
     disconnect      revoke at Google (best effort) and delete the stored token
     search          { q?, folder_id?, scope?: "mine"|"shared", page_token? }   (modes internal / readonly)
     get_file        { file_id }  metadata + exact "anyone with the link" status
     picker_token    short-lived drive.file access token for Google Picker (mode picker ONLY)
     register_stream { file_id }  record that this admin's Drive file may be streamed to members (lesson-stream refuses unregistered files);
                     refuses formats browsers cannot play. Returns owner_uid, which the lesson stores in drive://<id>?owner=<uid>.
     proxy_token     { owner, force? }  SERVER-TO-SERVER ONLY (header x-internal-secret, no staff session): a short-lived
                     access token for the drive-proxy Worker that streams lessons. Never the refresh token.
     list_app_folders  sub-folders of the "Uniklife LMS" app folder
     create_folder   { name, parent_id? }  inside the app folder tree (drive.file)
     upload_init     { name, size, mime, folder_id? }  creates a RESUMABLE session; the browser PUTs the bytes to Google
     upload_done     { file_id }  audit the finished upload, return its metadata
     set_sharing     { file_id, confirm: true }  permissions.create reader/anyone — refused without confirm
     import_start / import_step / import_status / import_active / import_cancel   Drive → Cloudflare R2 as a resumable chunked job

   Secrets (function secrets, never in the repo):
     GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_OAUTH_REDIRECT_URI (exact, registered in Google Cloud),
     GOOGLE_TOKEN_ENC_KEY (>= 32 chars, e.g. `openssl rand -base64 48`),
     GOOGLE_DRIVE_MODE = internal | picker | readonly   (default internal),
     GOOGLE_DRIVE_ALLOWED_ORIGINS (comma list; default = origin of the redirect URI),
     GOOGLE_PICKER_API_KEY, GOOGLE_PICKER_APP_ID (picker mode only; both public identifiers).

   Security: tokens are never returned, logged or put in a URL. Access tokens are minted per isolate from the
   refresh token and cached in memory for < 50 minutes. CORS reflects only allow-listed origins. The redirect
   URI comes from env, never from the request (no open redirect). State is an authenticated-encrypted blob
   bound to the staff user id (CSRF), expires in 10 min, and carries the PKCE verifier. */

import { AwsClient } from "npm:aws4fetch@1.0.20";
import { callerUser, hasStaffPermission, serviceClient } from "../_shared/staff.ts";
import {
  allowedOrigin,
  decryptToken,
  driveQuote,
  encryptToken,
  isDriveId,
  openState,
  parseMode,
  pkceChallenge,
  randomUrlSafe,
  scopesFor,
  SCOPE_FILE,
  SCOPE_READONLY,
  sealState,
} from "../_shared/drive-crypto.ts";
import { classifyVideoFormat } from "../_shared/drive-stream.ts";

const env = (k: string) => Deno.env.get(k) ?? "";
const CLIENT_ID = () => env("GOOGLE_OAUTH_CLIENT_ID");
const CLIENT_SECRET = () => env("GOOGLE_OAUTH_CLIENT_SECRET");
const REDIRECT_URI = () => env("GOOGLE_OAUTH_REDIRECT_URI");
const ENC_KEY = () => env("GOOGLE_TOKEN_ENC_KEY");
const MODE = () => parseMode(env("GOOGLE_DRIVE_MODE"));
const configured = () => !!(CLIENT_ID() && CLIENT_SECRET() && REDIRECT_URI() && ENC_KEY().length >= 32);

const PART = 8 * 1024 * 1024; // R2 multipart part size (>= 5 MiB minimum, multiple of 256 KiB)
const MAX_IMPORT = 30 * 1024 ** 3;
const APP_FOLDER = "Uniklife LMS";

/* ------------------------------------------------------------------ errors */
class DErr extends Error {
  constructor(public code: string, public status: number, message: string, public extra: Record<string, unknown> = {}) {
    super(message);
  }
}
const FRIENDLY: Record<string, string> = {
  reconnect_required: "Google access ended. Reconnect Google.",
  rate_limited: "Google is busy. Try again in a moment.",
  quota: "Google quota reached for this file or account.",
  not_found: "File not found or not accessible to the connected account.",
  forbidden: "The connected Google account can't do that.",
  not_configured: "Google Drive isn't configured yet.",
  not_allowed: "Only the owner or a super admin can use Google Drive.",
  wrong_mode: "Not available in the current Google Drive mode.",
};

/** Map a Google error response to our codes. Only the machine `reason` is ever read — never echoed. */
async function googleError(res: Response): Promise<DErr> {
  let reason = "";
  try {
    const j = await res.json();
    reason = String(j?.error?.errors?.[0]?.reason ?? j?.error?.status ?? j?.error ?? "");
  } catch { /* not json */ }
  const retry = res.headers.get("retry-after");
  if (res.status === 401) return new DErr("reconnect_required", 409, FRIENDLY.reconnect_required);
  if (res.status === 404) return new DErr("not_found", 404, FRIENDLY.not_found);
  if (res.status === 429 || /rateLimit|RATE_LIMIT|userRateLimit|sharingRateLimit/i.test(reason)) {
    return new DErr("rate_limited", 429, FRIENDLY.rate_limited, { retry_after: Number(retry) || 5 });
  }
  if (/quota|storageQuota|downloadQuota|cannotDownload/i.test(reason)) return new DErr("quota", 429, FRIENDLY.quota);
  if (res.status === 403) return new DErr("forbidden", 403, FRIENDLY.forbidden);
  return new DErr("google_error", 502, "Google returned an unexpected error.", { upstream_status: res.status });
}

/* -------------------------------------------------------------------- CORS */
function allowList(): string[] {
  const explicit = env("GOOGLE_DRIVE_ALLOWED_ORIGINS").split(",").map((s) => s.trim()).filter(Boolean);
  if (explicit.length) return explicit;
  try {
    return [new URL(REDIRECT_URI()).origin];
  } catch {
    return [];
  }
}
function cors(req: Request): Record<string, string> {
  const o = allowedOrigin(req.headers.get("origin"), allowList());
  const h: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
  if (o) h["Access-Control-Allow-Origin"] = o;
  return h;
}
const reply = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), "content-type": "application/json", "cache-control": "no-store" } });

/* ------------------------------------------------------------ token plumbing */
type Conn = {
  user_id: string;
  email: string | null;
  scopes: string[];
  refresh_token_enc: string;
  app_folder_id: string | null;
  connected_at: string;
  revoked_at: string | null;
};
const tokenCache = new Map<string, { token: string; exp: number }>();

async function getConn(userId: string): Promise<Conn | null> {
  const { data } = await serviceClient().from("google_drive_connections").select("*").eq("user_id", userId).maybeSingle();
  return (data as Conn | null) ?? null;
}

async function accessToken(userId: string, force = false): Promise<{ token: string; conn: Conn }> {
  const conn = await getConn(userId);
  if (!conn) throw new DErr("reconnect_required", 409, "Google isn't connected.", { connected: false });
  if (conn.revoked_at) throw new DErr("reconnect_required", 409, FRIENDLY.reconnect_required);
  const hit = tokenCache.get(userId);
  if (!force && hit && hit.exp > Date.now() + 60_000) return { token: hit.token, conn };

  const refresh = await decryptToken(conn.refresh_token_enc, ENC_KEY(), userId);
  if (!refresh) throw new DErr("reconnect_required", 409, "Stored Google token can't be read (key changed?). Reconnect.");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: CLIENT_ID(),
      client_secret: CLIENT_SECRET(),
      refresh_token: refresh,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    let err = "";
    try { err = String((await res.json()).error ?? ""); } catch { /* ignore */ }
    if (err === "invalid_grant" || res.status === 400 || res.status === 401) {
      // Revoked, expired (7-day Testing-mode expiry) or password-changed: say so, keep the row for the UI state.
      tokenCache.delete(userId);
      await serviceClient().from("google_drive_connections").update({ revoked_at: new Date().toISOString() }).eq("user_id", userId);
      throw new DErr("reconnect_required", 409, FRIENDLY.reconnect_required, { reason: "invalid_grant" });
    }
    throw new DErr("rate_limited", 503, "Google sign-in is unavailable right now.", { retry_after: 10 });
  }
  const j = await res.json();
  tokenCache.set(userId, { token: j.access_token, exp: Date.now() + Math.min(Number(j.expires_in) || 3000, 3000) * 1000 });
  return { token: j.access_token, conn };
}

/** Call a Google API as the connected account: one forced token refresh on 401, backoff on 429/5xx. */
async function gfetch(userId: string, url: string, init: RequestInit = {}, timeoutMs = 25_000): Promise<Response> {
  let { token } = await accessToken(userId);
  let refreshed = false;
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 401 && !refreshed) {
      refreshed = true;
      ({ token } = await accessToken(userId, true));
      continue;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await res.body?.cancel();
      await new Promise((r) => setTimeout(r, 600 * 2 ** attempt + Math.random() * 300));
      continue;
    }
    return res;
  }
}
async function gjson<T>(userId: string, url: string, init: RequestInit = {}): Promise<T> {
  const res = await gfetch(userId, url, init);
  if (!res.ok) throw await googleError(res);
  return await res.json() as T;
}

const DRIVE = "https://www.googleapis.com/drive/v3";
const FILE_FIELDS =
  "id,name,mimeType,size,thumbnailLink,modifiedTime,shared,owners(displayName,emailAddress),permissions(type,role),videoMediaMetadata(durationMillis,width,height),parents,trashed";

type GFile = {
  id: string; name: string; mimeType: string; size?: string; thumbnailLink?: string; modifiedTime?: string;
  shared?: boolean; owners?: { displayName?: string; emailAddress?: string }[]; permissions?: { type: string; role: string }[];
  videoMediaMetadata?: { durationMillis?: string; width?: number; height?: number }; parents?: string[]; trashed?: boolean;
};
function shape(f: GFile) {
  let link: "anyone" | "restricted" | "unknown" = "unknown";
  if (f.permissions?.length) link = f.permissions.some((p) => p.type === "anyone") ? "anyone" : "restricted";
  else if (f.shared === false) link = "restricted";
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    isFolder: f.mimeType === "application/vnd.google-apps.folder",
    size: f.size,
    durationMs: f.videoMediaMetadata?.durationMillis,
    width: f.videoMediaMetadata?.width,
    height: f.videoMediaMetadata?.height,
    thumbnailLink: f.thumbnailLink,
    owner: f.owners?.[0]?.displayName || f.owners?.[0]?.emailAddress,
    modifiedTime: f.modifiedTime,
    link,
  };
}

/* ------------------------------------------------------------------- audit */
async function audit(actor: string, action: string, subjectId: string | null, meta: Record<string, unknown> = {}) {
  try {
    await serviceClient().from("audit_logs").insert({
      actor_id: actor, action, subject_type: "google_drive", subject_id: subjectId, meta,
    });
  } catch { /* an audit hiccup must not turn a finished action into an error */ }
}

/* ---------------------------------------------------------------- R2 helpers */
async function r2Config() {
  const { data } = await serviceClient().from("storage_settings").select("*").eq("id", "default").maybeSingle();
  const c = (data ?? {}) as Record<string, string>;
  const ok = !!(c.r2_account_id && c.r2_bucket && c.r2_public_base_url && c.r2_access_key_id && c.r2_secret_access_key);
  return { ok, c };
}
const r2 = (c: Record<string, string>) =>
  new AwsClient({ accessKeyId: c.r2_access_key_id, secretAccessKey: c.r2_secret_access_key, region: "auto", service: "s3" });
const r2Url = (c: Record<string, string>, key: string) =>
  `https://${c.r2_account_id}.r2.cloudflarestorage.com/${c.r2_bucket}/${encodeURI(key)}`;
const baseUrl = (v: string) => {
  const t = v.trim().replace(/\/+$/, "");
  return /^https?:\/\//i.test(t) ? t : `https://${t}`;
};
const safeName = (n: string) => n.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "video";

/* ------------------------------------------------------------------ handler */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(req) });
  if (req.method !== "POST") return reply(req, { error: "POST only", code: "bad_request" }, 405);

  // Server-to-server (the drive-proxy Worker): authenticated by the shared secret, never by a browser session.
  if (req.headers.has("x-internal-secret")) return await internalCall(req);

  // A browser origin that isn't ours gets nothing — even before we look at who it claims to be.
  const origin = req.headers.get("origin");
  if (origin && !allowedOrigin(origin, allowList())) return reply(req, { error: "Origin not allowed", code: "forbidden" }, 403);

  const user = await callerUser(req);
  if (!user) return reply(req, { error: "Sign in first", code: "not_allowed" }, 401);
  if (!(await hasStaffPermission(user, "drive.manage"))) {
    return reply(req, { error: FRIENDLY.not_allowed, code: "not_allowed" }, 403);
  }

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty */ }
  const action = String(body.action ?? "");
  const mode = MODE();

  try {
    if (action === "status") return reply(req, await status(user.id, mode));
    if (!configured()) throw new DErr("not_configured", 503, FRIENDLY.not_configured);

    switch (action) {
      /* ------------------------------------------------------------ OAuth */
      case "auth_url": {
        const verifier = randomUrlSafe(48);
        const state = await sealState({ uid: user.id, exp: Date.now() + 10 * 60_000, verifier }, ENC_KEY());
        const q = new URLSearchParams({
          client_id: CLIENT_ID(),
          redirect_uri: REDIRECT_URI(),
          response_type: "code",
          scope: scopesFor(mode).join(" "),
          access_type: "offline",
          prompt: "consent",
          include_granted_scopes: "false",
          state,
          code_challenge: await pkceChallenge(verifier),
          code_challenge_method: "S256",
        });
        return reply(req, { url: `https://accounts.google.com/o/oauth2/v2/auth?${q}`, redirect_uri: REDIRECT_URI() });
      }
      case "callback": {
        const st = await openState(String(body.state ?? ""), ENC_KEY(), user.id);
        if (!st) throw new DErr("bad_state", 400, "This sign-in link is invalid or expired. Start again.");
        const code = String(body.code ?? "");
        if (!code || code.length > 2048) throw new DErr("bad_request", 400, "Missing code.");
        const res = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code, client_id: CLIENT_ID(), client_secret: CLIENT_SECRET(), redirect_uri: REDIRECT_URI(),
            grant_type: "authorization_code", code_verifier: st.verifier,
          }),
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) throw new DErr("bad_state", 400, "Google rejected the sign-in. Start again.");
        const t = await res.json();
        const granted = String(t.scope ?? "").split(" ").filter(Boolean);
        const need = [SCOPE_FILE, ...(mode === "picker" ? [] : [SCOPE_READONLY])];
        const missing = need.filter((s) => !granted.includes(s));
        if (missing.length) {
          throw new DErr("missing_scope", 400, "Google Drive access wasn't fully granted. Tick every permission box on the Google screen and try again.");
        }
        if (!t.refresh_token) {
          throw new DErr("no_refresh", 400, "Google didn't issue a long-lived token. Remove this app at myaccount.google.com/permissions and connect again.");
        }
        let email: string | null = null;
        try {
          const payload = JSON.parse(atob(String(t.id_token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
          email = typeof payload.email === "string" ? payload.email : null;
        } catch { /* optional */ }
        const enc = await encryptToken(String(t.refresh_token), ENC_KEY(), user.id);
        const { error } = await serviceClient().from("google_drive_connections").upsert({
          user_id: user.id, email, scopes: granted, refresh_token_enc: enc,
          connected_at: new Date().toISOString(), revoked_at: null, app_folder_id: null,
        });
        if (error) throw new DErr("db", 500, "Couldn't save the connection.");
        tokenCache.set(user.id, { token: t.access_token, exp: Date.now() + Math.min(Number(t.expires_in) || 3000, 3000) * 1000 });
        await audit(user.id, "drive.connect", user.id, { email, mode, scopes: granted });
        return reply(req, await status(user.id, mode));
      }
      case "disconnect": {
        const conn = await getConn(user.id);
        if (conn) {
          const refresh = await decryptToken(conn.refresh_token_enc, ENC_KEY(), user.id);
          if (refresh) {
            try {
              await fetch("https://oauth2.googleapis.com/revoke", {
                method: "POST",
                headers: { "content-type": "application/x-www-form-urlencoded" },
                body: new URLSearchParams({ token: refresh }),
                signal: AbortSignal.timeout(10_000),
              });
            } catch { /* best effort */ }
          }
          await serviceClient().from("google_drive_connections").delete().eq("user_id", user.id);
          tokenCache.delete(user.id);
          await audit(user.id, "drive.disconnect", user.id, { email: conn.email });
        }
        return reply(req, await status(user.id, mode));
      }

      /* ------------------------------------------------------------- read */
      case "search": {
        if (mode === "picker") throw new DErr("wrong_mode", 400, FRIENDLY.wrong_mode);
        const text = String(body.q ?? "").trim().slice(0, 120);
        const folder = body.folder_id ? String(body.folder_id) : "";
        if (folder && !isDriveId(folder) && folder !== "root") throw new DErr("bad_request", 400, "Bad folder.");
        const shared = body.scope === "shared";
        const parts = ["trashed = false"];
        if (text) {
          parts.push(`name contains ${driveQuote(text)}`, "mimeType contains 'video/'");
          if (folder) parts.push(`${driveQuote(folder)} in parents`);
        } else if (shared && !folder) {
          parts.push("sharedWithMe = true", "(mimeType contains 'video/' or mimeType = 'application/vnd.google-apps.folder')");
        } else {
          parts.push(`${driveQuote(folder || "root")} in parents`, "(mimeType contains 'video/' or mimeType = 'application/vnd.google-apps.folder')");
        }
        const p = new URLSearchParams({
          q: parts.join(" and "),
          pageSize: "30",
          fields: `nextPageToken,files(${FILE_FIELDS})`,
          orderBy: text ? "modifiedTime desc" : "folder,name_natural",
          supportsAllDrives: "true",
          includeItemsFromAllDrives: "true",
        });
        if (body.page_token) p.set("pageToken", String(body.page_token).slice(0, 2000));
        const j = await gjson<{ files: GFile[]; nextPageToken?: string }>(user.id, `${DRIVE}/files?${p}`);
        return reply(req, { files: j.files.map(shape), next_page_token: j.nextPageToken ?? null });
      }
      case "get_file": {
        const id = String(body.file_id ?? "");
        if (!isDriveId(id)) throw new DErr("bad_request", 400, "Bad file id.");
        const f = await gjson<GFile>(user.id, `${DRIVE}/files/${id}?supportsAllDrives=true&fields=${encodeURIComponent(FILE_FIELDS)}`);
        const out = shape(f);
        try { // exact link status; may be unavailable for files we only have read access to
          const pl = await gjson<{ permissions: { type: string; role: string }[] }>(
            user.id, `${DRIVE}/files/${id}/permissions?supportsAllDrives=true&fields=permissions(type,role)`,
          );
          out.link = pl.permissions.some((x) => x.type === "anyone") ? "anyone" : "restricted";
        } catch (e) {
          if (e instanceof DErr && e.code === "reconnect_required") throw e;
        }
        return reply(req, { file: out, trashed: !!f.trashed, owner_uid: user.id });
      }
      case "picker_token": {
        if (mode !== "picker") throw new DErr("wrong_mode", 400, FRIENDLY.wrong_mode);
        const { token, conn } = await accessToken(user.id);
        // Refuse to hand a broad token to the browser: only a drive.file-only connection qualifies.
        if (conn.scopes.includes(SCOPE_READONLY)) throw new DErr("wrong_mode", 400, "Reconnect Google in picker mode.");
        return reply(req, { access_token: token, expires_in: 2400 });
      }

      case "register_stream": {
        const id = String(body.file_id ?? "");
        if (!isDriveId(id)) throw new DErr("bad_request", 400, "Bad file id.");
        const f = await gjson<GFile>(user.id, `${DRIVE}/files/${id}?supportsAllDrives=true&fields=${encodeURIComponent(FILE_FIELDS)}`);
        if (f.trashed) throw new DErr("not_found", 404, FRIENDLY.not_found);
        const advice = classifyVideoFormat({
          mimeType: f.mimeType, name: f.name, size: f.size, durationMs: f.videoMediaMetadata?.durationMillis, height: f.videoMediaMetadata?.height,
        });
        if (advice.level === "block") throw new DErr("unsupported_format", 400, advice.reasons[0] ?? "That video format can't be streamed.");
        const { error } = await serviceClient().from("drive_stream_files").upsert({
          file_id: id, owner_id: user.id, name: f.name, mime_type: f.mimeType, size_bytes: Number(f.size) || null,
          registered_at: new Date().toISOString(),
        });
        if (error) throw new DErr("db", 500, "Couldn't register the file for streaming.");
        await audit(user.id, "drive.stream_register", id, { name: f.name, size: f.size });
        return reply(req, { ok: true, owner_uid: user.id, file: shape(f), advice });
      }

      /* ----------------------------------------------------------- upload */
      case "list_app_folders": {
        const conn = await getConn(user.id);
        if (!conn?.app_folder_id) return reply(req, { files: [] });
        const p = new URLSearchParams({
          q: `${driveQuote(conn.app_folder_id)} in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'`,
          pageSize: "100", fields: "files(id,name,mimeType)", orderBy: "name_natural", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
        });
        const j = await gjson<{ files: GFile[] }>(user.id, `${DRIVE}/files?${p}`);
        return reply(req, { files: j.files.map(shape) });
      }
      case "create_folder": {
        const name = String(body.name ?? "").trim().slice(0, 100);
        if (!name) throw new DErr("bad_request", 400, "Folder name required.");
        const parent = await ensureAppFolder(user.id);
        const parentId = body.parent_id ? String(body.parent_id) : parent;
        if (!isDriveId(parentId)) throw new DErr("bad_request", 400, "Bad parent.");
        const f = await gjson<GFile>(user.id, `${DRIVE}/files?supportsAllDrives=true&fields=id,name,mimeType`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ name, mimeType: "application/vnd.google-apps.folder", parents: [parentId] }),
        });
        return reply(req, { folder: shape(f) });
      }
      case "upload_init": {
        const name = String(body.name ?? "").trim().slice(0, 200);
        const size = Number(body.size);
        const mime = String(body.mime ?? "");
        if (!name || !Number.isFinite(size) || size <= 0 || size > 20 * 1024 ** 3) throw new DErr("bad_request", 400, "Bad file.");
        if (!/^video\/[a-z0-9.+-]+$/i.test(mime)) throw new DErr("bad_request", 400, "Only video files can be uploaded here.");
        if (!origin) throw new DErr("forbidden", 403, "Browser uploads need an allowed origin.");
        const folder = body.folder_id ? String(body.folder_id) : await ensureAppFolder(user.id);
        if (!isDriveId(folder)) throw new DErr("bad_request", 400, "Bad folder.");
        const res = await gfetch(
          user.id,
          "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id,name,mimeType,size",
          {
            method: "POST",
            headers: {
              "content-type": "application/json; charset=UTF-8",
              "x-upload-content-type": mime,
              "x-upload-content-length": String(size),
              // The session only accepts CORS PUTs from the origin that opened it.
              origin,
            },
            body: JSON.stringify({ name, mimeType: mime, parents: [folder] }),
          },
        );
        if (!res.ok) throw await googleError(res);
        const session = res.headers.get("location") ?? "";
        if (!session.startsWith("https://www.googleapis.com/upload/")) throw new DErr("google_error", 502, "Google didn't start the upload.");
        await audit(user.id, "drive.upload_start", null, { name, size, folder });
        return reply(req, { session_uri: session, folder_id: folder, chunk_bytes: PART });
      }
      case "upload_done": {
        const id = String(body.file_id ?? "");
        if (!isDriveId(id)) throw new DErr("bad_request", 400, "Bad file id.");
        const f = await gjson<GFile>(user.id, `${DRIVE}/files/${id}?supportsAllDrives=true&fields=${encodeURIComponent(FILE_FIELDS)}`);
        await audit(user.id, "drive.upload", id, { name: f.name, size: f.size });
        return reply(req, { file: shape(f) });
      }

      /* ---------------------------------------------------------- sharing */
      case "set_sharing": {
        if (body.confirm !== true) throw new DErr("confirm_required", 400, "Sharing is only changed after explicit confirmation.");
        const id = String(body.file_id ?? "");
        if (!isDriveId(id)) throw new DErr("bad_request", 400, "Bad file id.");
        await gjson(user.id, `${DRIVE}/files/${id}/permissions?supportsAllDrives=true&fields=id`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ role: "reader", type: "anyone", allowFileDiscovery: false }),
        });
        await audit(user.id, "drive.share_anyone", id, { role: "reader" });
        return reply(req, { ok: true, link: "anyone" });
      }

      /* ---------------------------------------------------- Drive → R2 job */
      case "import_active": {
        // With file_id: latest running/done copy of that file by this admin (resume or adopt after a reload).
        // Without: the admin's latest still-running copy of any file (so reopening the dialog can resume it).
        const fid = body.file_id == null ? "" : String(body.file_id);
        if (fid && !isDriveId(fid)) throw new DErr("bad_request", 400, "Bad file id.");
        let q = serviceClient().from("drive_r2_imports").select("*").eq("user_id", user.id);
        q = fid ? q.eq("file_id", fid).in("status", ["running", "done"]) : q.eq("status", "running");
        const { data } = await q.order("created_at", { ascending: false }).limit(1).maybeSingle();
        return reply(req, { job: data ? jobView(data) : null });
      }
      case "import_start": {
        const id = String(body.file_id ?? "");
        if (!isDriveId(id)) throw new DErr("bad_request", 400, "Bad file id.");
        // Idempotent: a copy already running for this file is continued, not duplicated.
        const { data: existing } = await serviceClient().from("drive_r2_imports").select("*")
          .eq("user_id", user.id).eq("file_id", id).eq("status", "running")
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (existing) return reply(req, { job: jobView(existing) });
        const rc = await r2Config();
        if (!rc.ok) throw new DErr("r2_not_configured", 400, "Cloudflare R2 isn't fully configured (Admin → Storage).");
        const f = await gjson<GFile>(user.id, `${DRIVE}/files/${id}?supportsAllDrives=true&fields=id,name,mimeType,size`);
        const size = Number(f.size);
        if (!/^video\//i.test(f.mimeType)) throw new DErr("bad_request", 400, "Only video files can be imported.");
        if (!Number.isFinite(size) || size <= 0) throw new DErr("bad_request", 400, "Google didn't report a size for this file.");
        if (size > MAX_IMPORT) throw new DErr("bad_request", 400, "That file is over 30 GB.");
        const ext = (/\.[a-z0-9]{2,5}$/i.exec(f.name)?.[0] ?? ".mp4").toLowerCase();
        const key = `videos/drive-imports/${user.id}/${Date.now()}-${safeName(f.name.replace(/\.[^.]+$/, ""))}${ext}`;
        const create = await r2(rc.c).fetch(`${r2Url(rc.c, key)}?uploads`, { method: "POST", headers: { "content-type": f.mimeType } });
        if (!create.ok) throw new DErr("r2_error", 502, "Couldn't start the copy to R2.");
        const uploadId = /<UploadId>([^<]+)<\/UploadId>/.exec(await create.text())?.[1];
        if (!uploadId) throw new DErr("r2_error", 502, "R2 didn't return an upload id.");
        const { data, error } = await serviceClient().from("drive_r2_imports").insert({
          user_id: user.id, file_id: id, name: f.name, mime_type: f.mimeType, size_bytes: size, r2_key: key, upload_id: uploadId,
        }).select("*").single();
        if (error) throw new DErr("db", 500, "Couldn't create the import job.");
        await audit(user.id, "drive.import_start", id, { name: f.name, size, r2_key: key });
        return reply(req, { job: jobView(data) });
      }
      case "import_step": {
        const job = await loadJob(user.id, String(body.job_id ?? ""));
        if (job.status !== "running") return reply(req, { job: jobView(job) });
        const rc = await r2Config();
        if (!rc.ok) throw new DErr("r2_not_configured", 400, "Cloudflare R2 isn't fully configured.");
        const start = Number(job.next_offset);
        const end = Math.min(start + PART, Number(job.size_bytes)) - 1;
        const dl = await gfetch(
          user.id,
          `${DRIVE}/files/${job.file_id}?alt=media&supportsAllDrives=true&acknowledgeAbuse=false`,
          { headers: { range: `bytes=${start}-${end}` } },
          120_000,
        );
        if (dl.status !== 206 && !(dl.status === 200 && start === 0 && end + 1 === Number(job.size_bytes))) {
          const e = dl.ok ? new DErr("google_error", 502, "Google ignored the range request.") : await googleError(dl);
          if (e.code !== "rate_limited") await failJob(job.id, e.code); // rate limits are retried, not fatal
          throw e;
        }
        const buf = await dl.arrayBuffer();
        if (buf.byteLength !== end - start + 1) {
          throw new DErr("google_error", 502, "Short read from Google — retry.", { retry_after: 2 });
        }
        const partNo = job.parts.length + 1;
        const up = await r2(rc.c).fetch(`${r2Url(rc.c, job.r2_key)}?partNumber=${partNo}&uploadId=${encodeURIComponent(job.upload_id)}`, {
          method: "PUT", body: buf,
        });
        if (!up.ok) throw new DErr("r2_error", 502, "R2 rejected a part — retry.", { retry_after: 2 });
        const etag = up.headers.get("etag") ?? "";
        const parts = [...job.parts, { n: partNo, etag }];
        const done = end + 1 >= Number(job.size_bytes);
        // Compare-and-set on next_offset: two tabs stepping the same job can't double-count a part.
        const { data: upd } = await serviceClient().from("drive_r2_imports")
          .update({ next_offset: end + 1, parts, updated_at: new Date().toISOString() })
          .eq("id", job.id).eq("next_offset", start).select("*").maybeSingle();
        if (!upd) return reply(req, { job: jobView(await loadJob(user.id, job.id)), conflict: true });
        if (!done) return reply(req, { job: jobView(upd) });

        const xml = `<CompleteMultipartUpload>${parts.map((p: { n: number; etag: string }) => `<Part><PartNumber>${p.n}</PartNumber><ETag>${p.etag}</ETag></Part>`).join("")}</CompleteMultipartUpload>`;
        const fin = await r2(rc.c).fetch(`${r2Url(rc.c, job.r2_key)}?uploadId=${encodeURIComponent(job.upload_id)}`, {
          method: "POST", body: xml, headers: { "content-type": "application/xml" },
        });
        if (!fin.ok) {
          await failJob(job.id, "r2_complete");
          throw new DErr("r2_error", 502, "R2 couldn't finish the file.");
        }
        const url = `${baseUrl(rc.c.r2_public_base_url)}/${job.r2_key}`;
        const { data: fin2 } = await serviceClient().from("drive_r2_imports")
          .update({ status: "done", final_url: url, updated_at: new Date().toISOString() }).eq("id", job.id).select("*").single();
        await audit(user.id, "drive.import_done", job.file_id, { r2_key: job.r2_key, size: job.size_bytes });
        return reply(req, { job: jobView(fin2) });
      }
      case "import_status":
        return reply(req, { job: jobView(await loadJob(user.id, String(body.job_id ?? ""))) });
      case "import_cancel": {
        const job = await loadJob(user.id, String(body.job_id ?? ""));
        if (job.status === "running") {
          const rc = await r2Config();
          if (rc.ok && job.upload_id) {
            try { await r2(rc.c).fetch(`${r2Url(rc.c, job.r2_key)}?uploadId=${encodeURIComponent(job.upload_id)}`, { method: "DELETE" }); } catch { /* best effort */ }
          }
          await serviceClient().from("drive_r2_imports").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", job.id);
        }
        return reply(req, { job: jobView(await loadJob(user.id, job.id)) });
      }
      default:
        throw new DErr("bad_request", 400, `Unknown action "${action}"`);
    }
  } catch (e) {
    if (e instanceof DErr) {
      return reply(req, { error: e.message, code: e.code, ...e.extra }, e.status === 409 ? 409 : e.status);
    }
    // Never echo internals (they could contain request URLs); log only the error name.
    console.error("google-drive failed:", (e as Error)?.name);
    return reply(req, { error: "Something went wrong.", code: "internal" }, 500);
  }
});

/* -------------------------------------------------------------------- bits */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** proxy_token — the ONLY action reachable without a staff session. It hands the Worker a short-lived access token for
    the staff user who picked the file (drive.file: only that account can read it). The refresh token stays here. */
async function internalCall(req: Request): Promise<Response> {
  const secret = env("DRIVE_PROXY_SECRET");
  const given = req.headers.get("x-internal-secret") ?? "";
  if (!secret || !given || !safeEqual(given, secret)) return reply(req, { error: "Not allowed", code: "not_allowed" }, 403);
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* empty */ }
  if (body.action !== "proxy_token") return reply(req, { error: "Not allowed", code: "not_allowed" }, 403);
  try {
    if (!configured()) throw new DErr("not_configured", 503, FRIENDLY.not_configured);
    const owner = String(body.owner ?? "").toLowerCase();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(owner)) throw new DErr("bad_request", 400, "Bad owner.");
    const { token } = await accessToken(owner, body.force === true);
    const left = Math.floor(((tokenCache.get(owner)?.exp ?? Date.now() + 2_400_000) - Date.now()) / 1000);
    return reply(req, { access_token: token, expires_in: Math.max(60, Math.min(left, 3000)) });
  } catch (e) {
    if (e instanceof DErr) return reply(req, { error: e.message, code: e.code }, e.status);
    console.error("google-drive proxy_token failed:", (e as Error)?.name);
    return reply(req, { error: "Something went wrong.", code: "internal" }, 500);
  }
}

async function status(userId: string, mode: ReturnType<typeof parseMode>) {
  const base = {
    mode,
    configured: configured(),
    redirect_uri: configured() ? REDIRECT_URI() : null,
    scopes_wanted: scopesFor(mode),
  };
  if (!base.configured) return { ...base, connected: false, needs_reconnect: false, import_ready: false };
  const conn = await getConn(userId);
  const rc = await r2Config();
  const out: Record<string, unknown> = {
    ...base,
    connected: !!conn && !conn.revoked_at,
    needs_reconnect: !!conn?.revoked_at,
    email: conn?.email ?? null,
    connected_at: conn?.connected_at ?? null,
    import_ready: rc.ok,
  };
  // A mode change after connecting (e.g. picker → readonly) needs a fresh consent.
  if (conn && !conn.revoked_at) {
    const need = mode === "picker" ? [SCOPE_FILE] : [SCOPE_FILE, SCOPE_READONLY];
    if (need.some((s) => !conn.scopes.includes(s)) || (mode === "picker" && conn.scopes.includes(SCOPE_READONLY))) {
      out.connected = false;
      out.needs_reconnect = true;
    }
  }
  if (mode === "picker") out.picker = { api_key: env("GOOGLE_PICKER_API_KEY"), app_id: env("GOOGLE_PICKER_APP_ID") };
  return out;
}

async function ensureAppFolder(userId: string): Promise<string> {
  const conn = await getConn(userId);
  if (!conn) throw new DErr("reconnect_required", 409, FRIENDLY.reconnect_required);
  if (conn.app_folder_id) {
    const res = await gfetch(userId, `${DRIVE}/files/${conn.app_folder_id}?fields=id,trashed`);
    if (res.ok) {
      const f = await res.json();
      if (!f.trashed) return conn.app_folder_id;
    } else await res.body?.cancel();
  }
  const f = await gjson<GFile>(userId, `${DRIVE}/files?fields=id`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: APP_FOLDER, mimeType: "application/vnd.google-apps.folder" }),
  });
  await serviceClient().from("google_drive_connections").update({ app_folder_id: f.id }).eq("user_id", userId);
  return f.id;
}

// deno-lint-ignore no-explicit-any
type Job = any;
async function loadJob(userId: string, id: string): Promise<Job> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new DErr("bad_request", 400, "Bad job id.");
  const { data } = await serviceClient().from("drive_r2_imports").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!data) throw new DErr("not_found", 404, "Import job not found.");
  return data;
}
async function failJob(id: string, code: string) {
  await serviceClient().from("drive_r2_imports").update({ status: "failed", error: code, updated_at: new Date().toISOString() }).eq("id", id);
}
function jobView(j: Job) {
  return {
    id: j.id, file_id: j.file_id, name: j.name, status: j.status, error: j.error,
    size_bytes: Number(j.size_bytes), copied_bytes: Number(j.next_offset), final_url: j.final_url,
  };
}
