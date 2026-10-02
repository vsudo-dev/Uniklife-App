"use client";

/* Secure lesson video — the browser half.

   A lesson with provider "secure" is encrypted HLS in private R2, served only by
   the media Worker to a request carrying a short-lived token. This module:
     1. asks the `lesson-stream` edge function for tokens (that function applies
        the same access rule as the rest of the LMS: enrolment, preview, drip,
        sequential unlock),
     2. wires hls.js so every playlist / segment / key request carries the right
        token (playlists: 1 h token, segments + key: 5 min token),
     3. asks again every ~4 minutes — so a removed enrolment stops the video
        within minutes — and once on an "expired" reply,
     4. starts on the 480p rung (the right default for 4G in India) and then lets
        hls.js adapt, and exposes the rungs for a quality menu.

   Nothing here can stop a determined person with screen-recording software; it
   removes the easy ways (a copyable file URL, a downloadable MP4, a key anyone
   can fetch). See docs/secure-lesson-video.md. */

import { supabase } from "@/lib/supabase/client";

export type StreamSession = {
  url: string;
  playlistToken: string;
  segmentToken: string;
  expiresAt: string;
  segmentExpiresAt: string;
  refreshInSeconds: number;
};

export type StreamResult =
  | { ok: true; session: StreamSession }
  | { ok: false; status: number; message: string };

export type QualityLevel = { index: number; height: number; bitrate: number; label: string };

/** What the edge function's reasons mean to a member. */
function friendly(reason: string): string {
  const r = reason.toLowerCase();
  if (r.includes("not enrolled")) return "Enrol in this course to watch this lesson.";
  if (r.includes("scheduled")) return "This lesson hasn't been released to you yet.";
  if (r.includes("previous lesson")) return "Finish the previous lesson to unlock this one.";
  if (r.includes("previous chapter")) return "Finish the previous chapter to unlock this one.";
  if (r.includes("not signed in") || r.includes("sign in")) return "Sign in to watch this lesson.";
  if (r.includes("not configured")) return "Secure video isn't switched on yet. Please tell the course team.";
  return reason ? reason.charAt(0).toUpperCase() + reason.slice(1) : "This video isn't available right now.";
}

export async function fetchLessonStream(lessonId: string): Promise<StreamResult> {
  if (!supabase) return { ok: false, status: 0, message: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("lesson-stream", { body: { lessonId } });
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
    return { ok: false, status, message: friendly(reason) };
  }
  const s = data as Partial<StreamSession> | null;
  if (!s?.url || !s.playlistToken || !s.segmentToken) {
    return { ok: false, status: 0, message: "This video isn't available right now." };
  }
  return { ok: true, session: s as StreamSession };
}

/* ------------------------------------------------------------------ hls.js */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type HlsCtor = any;
const HLS_JS = "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js";

export async function loadHlsJs(): Promise<HlsCtor | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  if (!w.Hls) {
    await new Promise<void>((res, rej) => {
      const s = document.createElement("script");
      s.src = HLS_JS;
      s.onload = () => res();
      s.onerror = () => rej(new Error("hls.js failed to load"));
      document.head.appendChild(s);
    });
  }
  return w.Hls ?? null;
}

export type SecureHls = {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  hls: any;
  /** -1 = automatic, otherwise a level index from `onLevels`. */
  setLevel: (index: number) => void;
  destroy: () => void;
};

export function startSecureHls(opts: {
  Hls: HlsCtor;
  video: HTMLVideoElement;
  lessonId: string;
  session: StreamSession;
  /** Preferred starting height — 480p suits 4G. */
  startHeight?: number;
  onLevels?: (levels: QualityLevel[]) => void;
  onLevelSwitch?: (index: number) => void;
  /** A fatal problem the member should be told about. */
  onError?: (message: string) => void;
}): SecureHls {
  const { Hls, video, lessonId } = opts;
  const startHeight = opts.startHeight ?? 480;
  let session = opts.session;
  let dead = false;
  let refreshing: Promise<boolean> | null = null;

  const mediaHost = new URL(session.url).host;
  const tokenFor = (u: string): string => {
    let parsed: URL;
    try {
      parsed = new URL(u, session.url);
    } catch {
      return u;
    }
    if (parsed.host !== mediaHost) return u; // never leak a token to another host
    const isPlaylist = /\.m3u8$/i.test(parsed.pathname);
    parsed.searchParams.set("token", isPlaylist ? session.playlistToken : session.segmentToken);
    return parsed.toString();
  };

  // Ask the server again. Access is re-checked, so this is also how a removed
  // enrolment takes effect. Concurrent callers share one request.
  const refresh = (): Promise<boolean> => {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const r = await fetchLessonStream(lessonId);
      if (dead) return false;
      if (!r.ok) {
        // 401/403 = no longer allowed; anything else (offline blip) is retried next tick.
        if (r.status === 401 || r.status === 403) {
          opts.onError?.(r.message);
          try {
            hls.stopLoad();
            video.pause();
          } catch {
            /* ignore */
          }
        }
        return false;
      }
      session = r.session;
      return true;
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  };

  const hls = new Hls({
    enableWorker: true,
    autoStartLoad: false, // set the starting rung first, then load
    // hls.js calls this before each request; re-opening with the tokenised URL
    // means no custom header, so no CORS preflight per segment.
    xhrSetup: (xhr: XMLHttpRequest, url: string) => {
      xhr.open("GET", tokenFor(url), true);
    },
  });

  hls.on(Hls.Events.MANIFEST_PARSED, (_: unknown, data: { levels: { height?: number; bitrate?: number }[] }) => {
    const levels: QualityLevel[] = data.levels.map((l, index) => ({
      index,
      height: l.height ?? 0,
      bitrate: l.bitrate ?? 0,
      label: l.height ? `${l.height}p` : `${Math.round((l.bitrate ?? 0) / 1000)} kbps`,
    }));
    opts.onLevels?.(levels);
    // Start on the highest rung that is not above startHeight, else the lowest.
    const ok = levels.filter((l) => l.height > 0 && l.height <= startHeight);
    const pick = ok.length ? ok[ok.length - 1] : levels[0];
    if (pick) hls.startLevel = pick.index;
    hls.startLoad(-1);
  });

  hls.on(Hls.Events.LEVEL_SWITCHED, (_: unknown, d: { level: number }) => opts.onLevelSwitch?.(d.level));

  let netRetries = 0;
  hls.on(Hls.Events.ERROR, async (_: unknown, data: { fatal?: boolean; type?: string; response?: { code?: number } }) => {
    if (dead || !data.fatal) return;
    const code = data.response?.code;
    if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
      // 403 from the Worker = token expired (or access gone): fetch fresh tokens once, then resume.
      if ((code === 403 || code === 401) && netRetries < 3) {
        netRetries++;
        if (await refresh()) {
          hls.startLoad();
          return;
        }
        return; // refresh() already told the member if access is gone
      }
      if (netRetries < 3) {
        netRetries++;
        hls.startLoad();
        return;
      }
      opts.onError?.("The connection dropped. Check your internet and try again.");
    } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
      hls.recoverMediaError();
    } else {
      opts.onError?.("This video could not be played.");
    }
  });
  hls.on(Hls.Events.FRAG_LOADED, () => {
    netRetries = 0;
  });

  const timer = window.setInterval(() => void refresh(), Math.max(60, session.refreshInSeconds) * 1000);

  hls.loadSource(session.url);
  hls.attachMedia(video);

  return {
    hls,
    setLevel: (index: number) => {
      hls.currentLevel = index; // -1 = auto
    },
    destroy: () => {
      dead = true;
      window.clearInterval(timer);
      try {
        hls.destroy();
      } catch {
        /* ignore */
      }
    },
  };
}
