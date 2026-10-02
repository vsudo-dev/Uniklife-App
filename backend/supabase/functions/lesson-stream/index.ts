/* lesson-stream — decides whether a member may watch a secure lesson, and if so
   hands the player the short-lived tokens the media Worker (backend/media-worker)
   will accept.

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
     MEDIA_EMBED_TTL_SECONDS  optional — must equal the Worker's EMBED_TTL_SECONDS (default 1800) */

import { createClient } from "npm:@supabase/supabase-js@2";
import { SignJWT } from "npm:jose@6";
import { json, preflight } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission } from "../_shared/staff.ts";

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

  const secret = Deno.env.get("MEDIA_JWT_SECRET");
  if (!secret) return json({ error: "Secure video is not configured yet" }, 503);
  const base = (Deno.env.get("MEDIA_BASE_URL") ?? "https://media.uniklife.dev").replace(/\/+$/, "");

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });

  const { data: lesson } = await sb
    .from("lessons")
    .select("id, video_provider, module_id")
    .eq("id", lessonId)
    .maybeSingle();
  if (!lesson) return json({ error: "No such lesson" }, 404);
  if (lesson.video_provider !== "secure") return json({ error: "This lesson does not use secure video" }, 400);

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
