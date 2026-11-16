"use client";

/* Lessons played straight from Google Drive (provider "drive_stream") — the browser half.

   The lesson stores only a marker (drive://<file id>?owner=<admin id>). At play time we ask the `lesson-stream`
   edge function for a URL: it applies the same access rule as every other lesson video (enrolment, preview, drip,
   sequential unlock) and returns a short-lived URL on the drive-proxy Worker. A plain <video src> then plays it with
   HTTP Range, so seeking works and the Worker's block cache absorbs the load.

   The token lives in the URL (a <video> element cannot add a header), is bound to one lesson + one file, and expires.
   We ask again at ~80% of its life, which also re-checks access. */

import { supabase } from "@/lib/supabase/client";

export type DriveStreamSession = {
  url: string;
  expiresAt: string;
  refreshInSeconds: number;
};

export type DriveStreamResult =
  | { ok: true; session: DriveStreamSession }
  | { ok: false; status: number; message: string };

/** What a reason from the edge function or the Worker means to a member. Never a raw upstream message. */
export function driveStreamFriendly(reason: string): string {
  const r = (reason || "").toLowerCase();
  if (r.includes("not enrolled")) return "Enrol in this course to watch this lesson.";
  if (r.includes("scheduled")) return "This lesson hasn't been released to you yet.";
  if (r.includes("previous lesson")) return "Finish the previous lesson to unlock this one.";
  if (r.includes("previous chapter")) return "Finish the previous chapter to unlock this one.";
  if (r.includes("sign in") || r.includes("not signed in")) return "Sign in to watch this lesson.";
  if (r.includes("drive_busy") || r.includes("drive_quota") || r.includes("slow_down")) {
    return "This video is very busy right now. Please try again in a minute.";
  }
  if (r.includes("drive_reconnect") || r.includes("drive_unavailable") || r.includes("temporarily unavailable")) {
    return "This video is temporarily unavailable. Please tell the course team.";
  }
  if (r.includes("file_unavailable")) return "This video is no longer available. Please tell the course team.";
  if (r.includes("unsupported_format")) return "This video's format can't be played in the browser. Please tell the course team.";
  if (r.includes("not configured")) return "Drive video isn't switched on yet. Please tell the course team.";
  return "This video isn't available right now.";
}

export async function fetchDriveStream(lessonId: string): Promise<DriveStreamResult> {
  if (!supabase) return { ok: false, status: 0, message: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("lesson-stream", { body: { lessonId } });
  if (error) {
    let status = 0;
    let reason = "";
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx) {
        status = ctx.status;
        const j = await ctx.json();
        reason = String(j?.code ?? "") + " " + String(j?.error ?? "");
      }
    } catch {
      /* keep defaults */
    }
    return { ok: false, status, message: driveStreamFriendly(reason) };
  }
  const s = data as Partial<DriveStreamSession> | null;
  if (!s?.url) return { ok: false, status: 0, message: "This video isn't available right now." };
  return { ok: true, session: { url: s.url, expiresAt: s.expiresAt ?? "", refreshInSeconds: Math.max(60, s.refreshInSeconds ?? 5000) } };
}

/** After a <video> error: ask the Worker why (JSON body) so the member sees "busy, try again" rather than a generic
    failure. Falls back to a generic message when the probe itself can't be read (CORS, offline). */
export async function explainDriveStreamError(url: string): Promise<string> {
  try {
    const res = await fetch(url, { headers: { Range: "bytes=0-0" }, cache: "no-store" });
    if (res.ok) return "The connection dropped. Check your internet and try again.";
    const j = (await res.json().catch(() => null)) as { error?: string } | null;
    if (res.status === 403 && j?.error === "token_expired") return "token_expired";
    return driveStreamFriendly(j?.error ?? "");
  } catch {
    return "This video could not be played. Check your internet and try again.";
  }
}
