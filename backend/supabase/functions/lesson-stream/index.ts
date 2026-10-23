/* lesson-stream — decides whether a member may watch a secure lesson, and if so
   hands the player the short-lived tokens the media Worker (backend/media-worker)
   will accept.

   It also serves provider "drive_stream" (a video played straight from Google Drive through the
   drive-proxy Worker, backend/drive-proxy). Same access rule, different token:
     POST { lessonId }  ->  { url, expiresAt, refreshInSeconds, kind: "drive" }
   where url is  <DRIVE_PROXY_BASE_URL>/drive/<fileId>?token=<jwt>  — a plain progressive URL for <video> /
   expo-video. The token (typ "drive", aud "unikbiz-drive") names ONE lesson and ONE Drive file, signed with
   DRIVE_JWT_SECRET (a different secret from the HLS tokens, so neither Worker accepts the other's tokens).

   POST { lessonId, embed? }   (member's Supabase session)
     → { url, playlistToken, segmentToken, expiresAt, segmentExpiresAt, refreshInSeconds }

   embed:true is for the mobile app, whose native players cannot add a token to
   each request. The URL then carries the playlist token and ?embed=1; the media
   Worker hands back playlists with tokens already written into them, and the app
   asks again after refreshInSeconds (75% of the Worker's EMBED_TTL_SECONDS).
     or 4xx { error }   error is lesson_access_state's reason (not enrolled,
                        scheduled, finish the previous lesson, …) so the UI can say why.

   The decision is the SAME rule the rest of the LMS uses — lesson_access_state()
   — so enrolment, free previews, drip release and sequential unlock all apply to
   video bytes too, not just to the page that shows the lesson. Staff with
   learning.view may preview (that rule needs auth.uid(), which a service-role
   call does not have, so it is repeated here).

   The player calls this again every few minutes: each refresh re-checks access,
   so removing a member's enrolment stops their video within ~5 minutes.

   Secrets (supabase secrets set …):
     MEDIA_JWT_SECRET     required — same value as JWT_SECRET on the media Worker
     MEDIA_BASE_URL       default https://media.uniklife.dev
     MEDIA_IP_HASH_SALT   optional — only when the Worker runs with IP_BINDING=on
     MEDIA_EMBED_TTL_SECONDS  optional — must equal the Worker's EMBED_TTL_SECONDS (default 1800)
   Drive streaming (provider "drive_stream"):
     DRIVE_JWT_SECRET         required for those lessons (>= 32 chars) — same value as JWT_SECRET on the drive-proxy Worker
     DRIVE_PROXY_BASE_URL     default https://drive.uniklife.dev
     DRIVE_STREAM_TTL_SECONDS optional, default 7200 (clamped 900..21600) — how long a token lives; the player asks
                              again at 80% of it, which re-checks access */

import { createClient } from "npm:@supabase/supabase-js@2";
import { SignJWT } from "npm:jose@6";
import { json, preflight } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission } from "../_shared/staff.ts";
import { DRIVE_STREAM_PROVIDER, driveStreamTtl, parseDriveStreamUrl } from "../_shared/drive-stream.ts";

const PLAYLIST_TTL = 3600; // seconds — master + variant playlists
const SEGMENT_TTL = 300; // seconds — segments and the AES key
const REFRESH_IN = 240; // the web player should ask again after this long
const EMBED_TTL = (() => {
  const n = Number(Deno.env.get("MEDIA_EMBED_TTL_SECONDS"));
  return Math.min(3600, Math.max(300, Number.isFinite(n) && n > 0 ? Math.round(n) : 1800));
})();
const EMBED_REFRESH_IN = Math.round(EMBED_TTL * 0.75); // mobile: ask again at 75% of the baked-in token's life

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const enc = new TextEncoder();

async function hmacHex(salt: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(salt), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(value));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const user = await callerUser(req);
  if (!user) return json({ error: "Sign in to watch this lesson" }, 401);

  let lessonId = "";
  let embed = false;
  try {
    const b = await req.json();
    lessonId = String(b?.lessonId ?? "").trim();
    embed = b?.embed === true;
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  if (!UUID.test(lessonId)) return json({ error: "lessonId required" }, 400);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  const { data: lesson } = await sb
    .from("lessons")
    .select("id, video_provider, content_url, module_id")
    .eq("id", lessonId)
    .maybeSingle();
  if (!lesson) return json({ error: "No such lesson" }, 404);
  const isDrive = lesson.video_provider === DRIVE_STREAM_PROVIDER;
  if (lesson.video_provider !== "secure" && !isDrive) return json({ error: "This lesson does not use secure video" }, 400);

  const secret = Deno.env.get(isDrive ? "DRIVE_JWT_SECRET" : "MEDIA_JWT_SECRET");
  if (!secret || (isDrive && secret.length < 32)) {
    return json({ error: isDrive ? "Drive video is not configured yet" : "Secure video is not configured yet" }, 503);
  }
  const base = (isDrive
    ? (Deno.env.get("DRIVE_PROXY_BASE_URL") ?? "https://drive.uniklife.dev")
    : (Deno.env.get("MEDIA_BASE_URL") ?? "https://media.uniklife.dev")).replace(/\/+$/, "");

  const { data: mod } = await sb.from("course_modules").select("course_id").eq("id", lesson.module_id).maybeSingle();
  const courseId = String(mod?.course_id ?? "");

  // The one access rule. It is SECURITY DEFINER and locked to the service role.
  const { data: state, error: stateErr } = await sb.rpc("lesson_access_state", {
    p_lesson: lessonId,
    p_user: user.id,
  });
  if (stateErr) return json({ error: "Could not check access" }, 500);
  const row = (Array.isArray(state) ? state[0] : state) as { unlocked?: boolean; reason?: string } | null;

  let allowed = row?.unlocked === true;
  if (!allowed && (await hasStaffPermission(user, "learning.view"))) allowed = true;
  if (!allowed) return json({ error: row?.reason || "not enrolled" }, 403);

  if (isDrive) {
    const src = parseDriveStreamUrl(lesson.content_url);
    if (!src) return json({ error: "This lesson's Drive video is not set up correctly" }, 409);
    // The Google connection that can read the file must still be alive; otherwise say so plainly instead of
    // handing out a URL that would 503. (A revoked row is set by the google-drive function on invalid_grant.)
    // Only files an admin with drive.manage registered (google-drive: register_stream) can be streamed, so editing a
    // lesson's content_url alone can never point the proxy at some other file the owner's Google account can reach.
    const { data: reg } = await sb
      .from("drive_stream_files")
      .select("file_id")
      .eq("file_id", src.fileId)
      .eq("owner_id", src.owner)
      .maybeSingle();
    if (!reg) return json({ error: "This lesson's Drive video is not set up correctly" }, 409);
    const { data: conn } = await sb
      .from("google_drive_connections")
      .select("revoked_at")
      .eq("user_id", src.owner)
      .maybeSingle();
    if (!conn || conn.revoked_at) {
      return json({ error: "This video is temporarily unavailable. Please tell the course team.", code: "drive_unavailable" }, 503);
    }
    const ttl = driveStreamTtl(Deno.env.get("DRIVE_STREAM_TTL_SECONDS"));
    const iat = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({ typ: "drive", vid: lessonId, fid: src.fileId, own: src.owner })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer("unikbiz-lms")
      .setAudience("unikbiz-drive")
      .setSubject(user.id)
      .setIssuedAt(iat)
      .setExpirationTime(iat + ttl)
      .sign(enc.encode(secret));
    return json({
      kind: "drive",
      // The token rides in the query string: a <video> element cannot add a header. It is short-lived, bound to one
      // file, and the Worker never logs URLs.
      url: `${base}/drive/${src.fileId}?token=${token}`,
      expiresAt: new Date((iat + ttl) * 1000).toISOString(),
      refreshInSeconds: Math.round(ttl * 0.8),
    });
  }

  // Optional IP binding (must match the Worker's IP_BINDING / IP_HASH_SALT).
  let iph: string | undefined;
  const salt = Deno.env.get("MEDIA_IP_HASH_SALT");
  const ip = req.headers.get("cf-connecting-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (salt && ip) iph = await hmacHex(salt, ip);

  const now = Math.floor(Date.now() / 1000);
  const key = enc.encode(secret);
  const sign = (typ: "playlist" | "segment", ttl: number) =>
    new SignJWT({ typ, vid: lessonId, cid: courseId, email: user.email ?? "", ...(iph ? { iph } : {}) })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuer("unikbiz-lms")
      .setAudience("unikbiz-media")
      .setSubject(user.id)
      .setIssuedAt(now)
      .setExpirationTime(now + ttl)
      .sign(key);

  const [playlistToken, segmentToken] = await Promise.all([sign("playlist", PLAYLIST_TTL), sign("segment", SEGMENT_TTL)]);

  // Web: the URL carries no token — hls.js adds the right one to every request,
  // so tokens never sit in a URL that could be logged or shared.
  // Mobile (embed): the native player can't, so the playlist token rides in the URL
  // and the Worker bakes tokens into the playlists it returns.
  return json({
    url: embed
      ? `${base}/${lessonId}/master.m3u8?token=${playlistToken}&embed=1`
      : `${base}/${lessonId}/master.m3u8`,
    playlistToken,
    segmentToken,
    expiresAt: new Date((now + PLAYLIST_TTL) * 1000).toISOString(),
    segmentExpiresAt: new Date((now + SEGMENT_TTL) * 1000).toISOString(),
    refreshInSeconds: embed ? EMBED_REFRESH_IN : REFRESH_IN,
  });
});
