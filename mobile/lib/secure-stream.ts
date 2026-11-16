/**
 * Secure lesson video, app side.
 *
 * A lesson with provider "secure" is encrypted HLS in private storage, served by
 * the media Worker only to a request carrying a short-lived token. ExoPlayer
 * (Android) and AVPlayer (iOS) cannot add a token to each request the way the
 * website's player does, so we ask the `lesson-stream` function in "embed" mode:
 * it returns a master-playlist URL that carries our playlist token, and the
 * Worker hands back playlists with tokens already written into them. The native
 * player then plays it like any ordinary HLS stream.
 *
 * What the server decides is the same rule as the rest of the LMS
 * (lesson_access_state — enrolment, drip release, sequential unlock, free
 * preview), and it is asked again each time we refresh, so a removed enrolment
 * stops playback at the next refresh (about 23 minutes at most).
 */
import { supabase } from "@/lib/supabase";

export type SecureStream = {
  /** Master playlist URL, with its token. Play this. */
  url: string;
  /** Ask for a new URL after this many seconds (before the baked-in tokens expire). */
  refreshInSeconds: number;
};

export type SecureStreamResult =
  | { ok: true; stream: SecureStream }
  | { ok: false; status: number; message: string };

/** What the server's reasons mean to a learner. */
function friendly(reason: string): string {
  const r = reason.toLowerCase();
  if (r.includes("not enrolled")) return "Enrol in this course to watch this lesson.";
  if (r.includes("scheduled")) return "This lesson hasn't been released to you yet.";
  if (r.includes("previous lesson")) return "Finish the previous lesson to unlock this one.";
  if (r.includes("previous chapter")) return "Finish the previous chapter to unlock this one.";
  if (r.includes("sign in") || r.includes("not signed in")) return "Sign in to watch this lesson.";
  if (r.includes("not configured")) return "Secure video isn't switched on yet. Please tell the course team.";
  if (r.includes("temporarily unavailable")) return "This video is temporarily unavailable. Please tell the course team.";
  return reason ? reason.charAt(0).toUpperCase() + reason.slice(1) : "This video isn't available right now.";
}

/** True for answers that mean "you may not watch" (as opposed to a network blip). */
export const isAccessDenied = (r: SecureStreamResult) => !r.ok && (r.status === 401 || r.status === 403);

export async function fetchSecureStream(lessonId: string): Promise<SecureStreamResult> {
  if (!supabase) return { ok: false, status: 0, message: "Cloud is offline" };
  try {
    const { data, error } = await supabase.functions.invoke("lesson-stream", {
      body: { lessonId, embed: true },
    });
    if (error) {
      let status = 0;
      let reason = "";
      try {
        const ctx = (error as { context?: Response }).context;
        if (ctx) {
          status = ctx.status;
          reason = String((await ctx.json())?.error ?? "");
        }
      } catch {
        /* keep defaults */
      }
      // No response at all = the network, not a refusal.
      return { ok: false, status, message: status ? friendly(reason) : "Couldn't reach the server. Check your connection." };
    }
    const d = data as { url?: string; refreshInSeconds?: number } | null;
    if (!d?.url) return { ok: false, status: 0, message: "This video isn't available right now." };
    return { ok: true, stream: { url: d.url, refreshInSeconds: Math.max(60, d.refreshInSeconds ?? 1200) } };
  } catch {
    return { ok: false, status: 0, message: "Couldn't reach the server. Check your connection." };
  }
}
