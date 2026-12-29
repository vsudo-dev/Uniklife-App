"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Check, Loader2, X } from "@/components/ui/icons";
import {
  FullscreenEnter,
  FullscreenExit,
  Gear,
  PauseSolid,
  Pip,
  PlaySolid,
  SkipBack10,
  SkipForward10,
  VolumeHigh,
  VolumeOff,
} from "@/components/learning/player-icons";
import { explainDriveStreamError, fetchDriveStream } from "@/lib/drive-stream";
import { detectVideoProvider, type VideoProvider } from "@/lib/lms";
import {
  fetchLessonStream,
  loadHlsJs,
  startSecureHls,
  type QualityLevel,
  type SecureHls,
} from "@/lib/secure-stream";
import { cn } from "@/lib/utils";
import { vimeoParts } from "@/lib/video-embed";
import { SecureWatermark } from "./secure-watermark";

type Props = {
  url: string;
  provider?: VideoProvider | null;
  /** Provider "secure": the lesson to stream. Access is decided server-side. */
  lessonId?: string;
  /** Text drawn faintly over secure video — the viewer's email. */
  watermark?: string;
  title?: string;
  posterUrl?: string;
  className?: string;
  onEnded?: () => void;
  /** Fired while watching — local resume should use ~1s; cloud analytics throttle separately. */
  onProgress?: (payload: {
    currentTime: number;
    duration: number;
    ratio: number;
    playing: boolean;
  }) => void;
  /** Resume mid-video (seconds). Applied once when media is ready. */
  startAt?: number;
  /** Start playback when ready (mini player). */
  autoplay?: boolean;
  /** Progress emit interval ms (default 1000). */
  progressIntervalMs?: number;
  /**
   * Mini player mode — only play/pause + mute (+ optional close via onClose).
   * No scrubber, skip, speed, or fullscreen chrome.
   */
  compact?: boolean;
  /** Full player: show pop-out on the video top bar. */
  onPopOut?: () => void;
  /** Compact mini: close button. */
  onClose?: () => void;
  /** Compact mini: expand / return to course. */
  onExpand?: () => void;
};

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2] as const;
const SKIP = 10;

function ytId(url: string): string | null {
  return (
    url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([a-zA-Z0-9_-]{6,})/)?.[1] ?? null
  );
}

function vimeoId(url: string): string | null {
  return vimeoParts(url)?.id ?? null;
}

function isHls(url: string) {
  return /\.m3u8($|\?)/i.test(url);
}

/* A fresh, unique query param on every call — never the same URL twice.
   Some HLS origins (seen on Bunny Stream) answer a byte-range request for a
   manifest they have cached compressed with Content-Encoding still set on the
   206 — an invalid combination no browser can decode
   (net::ERR_CONTENT_DECODING_FAILED). That Range request shows up the moment
   an earlier fetch of the exact same URL was interrupted (a fast remount —
   React's development double-effect is the reliable way to see it, but a slow
   connection or a backgrounded tab causes the same thing in production) and
   the browser's cache tries to resume it. A literally identical URL is what
   lets that resume happen; busting it here means the retry a remount causes
   is a plain, uncached GET the origin cannot mishandle this way. */
function bustHlsUrl(url: string): string {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}_hlsb=${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

function fmt(t: number) {
  if (!Number.isFinite(t) || t < 0) return "0:00";
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = Math.floor(t % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

type Engine = "file" | "youtube" | "vimeo";

function resolveEngine(url: string, provider?: VideoProvider | null): Engine {
  const p = provider || detectVideoProvider(url);
  if (p === "youtube") return "youtube";
  if (p === "vimeo") return "vimeo";
  return "file";
}

/**
 * Uniklife Learning player — YouTube / Netflix / LMS chrome.
 * Space/K play · ←/→ or J/L seek · F fullscreen · M mute · I PiP · </> speed
 */
export function NativeMediaPlayer({
  url,
  provider,
  lessonId,
  watermark,
  title,
  posterUrl,
  className,
  onEnded,
  onProgress,
  startAt = 0,
  autoplay = false,
  progressIntervalMs = 1000,
  compact = false,
  onPopOut,
  onClose,
  onExpand,
}: Props) {
  const uid = useId().replace(/:/g, "");
  const rootRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const apiRef = useRef<any>(null);
  const hideTimer = useRef<number | null>(null);
  const pollRef = useRef<number | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const playingRef = useRef(false);
  const durationRef = useRef(0);
  const timeRef = useRef(0);
  const rateRef = useRef(1);
  const mutedRef = useRef(false);
  const startAtRef = useRef(startAt);
  const didResumeRef = useRef(false);
  const autoplayRef = useRef(autoplay);
  const onProgressRef = useRef(onProgress);
  const onEndedRef = useRef(onEnded);
  const progressIntervalRef = useRef(progressIntervalMs);
  const lastProgressEmit = useRef(0);

  /* Secure lessons have no public URL to play: the stream is requested by lesson
     id and the server decides whether this member may watch. */
  const secure = provider === "secure" && !!lessonId;
  /* Drive video played by our own player: the URL is requested by lesson id (like "secure"), but it is a plain
     progressive file served with Range by the drive-proxy Worker, so it needs no hls.js and no watermark. */
  const driveStream = provider === "drive_stream" && !!lessonId;
  const engine: Engine | null = secure || driveStream ? "file" : url?.trim() ? resolveEngine(url, provider) : null;
  engineRef.current = engine;
  const secureRef = useRef<SecureHls | null>(null);
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [quality, setQuality] = useState(-1); // -1 = auto
  const [activeLevel, setActiveLevel] = useState(-1);
  const [qualityOpen, setQualityOpen] = useState(false);

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [fs, setFs] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [chromeOn, setChromeOn] = useState(true);
  const [buffering, setBuffering] = useState(!!url || secure || driveStream);
  const [error, setError] = useState<string | null>(null);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [scrubHover, setScrubHover] = useState(false);
  const [volume, setVolume] = useState(1);
  const [buffered, setBuffered] = useState(0);
  const [pipOn, setPipOn] = useState(false);
  const [volOpen, setVolOpen] = useState(false);
  const [seekFlash, setSeekFlash] = useState<{ side: "left" | "right"; seconds: number } | null>(
    null,
  );
  const lastVol = useRef(1);
  const volumeRef = useRef(1);
  const seekFlashTimer = useRef<number | null>(null);

  playingRef.current = playing;
  durationRef.current = duration;
  timeRef.current = time;
  rateRef.current = rate;
  mutedRef.current = muted;
  volumeRef.current = volume;
  autoplayRef.current = autoplay;
  onProgressRef.current = onProgress;
  onEndedRef.current = onEnded;
  progressIntervalRef.current = progressIntervalMs;

  // Capture resume offset when URL changes only (never mid-playback).
  useEffect(() => {
    startAtRef.current = startAt;
    didResumeRef.current = false;
    lastProgressEmit.current = 0;
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps -- startAt read once per URL

  // Keep startAt ref fresh before first resume, without resetting didResume.
  useEffect(() => {
    if (!didResumeRef.current) startAtRef.current = startAt;
  }, [startAt]);

  const showFlash = useCallback((msg: string) => {
    setFlash(msg);
    window.setTimeout(() => setFlash(null), 700);
  }, []);

  const bumpChrome = useCallback(() => {
    setChromeOn(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (playingRef.current && !speedOpen && !qualityOpen) setChromeOn(false);
    }, 2800);
  }, [speedOpen, qualityOpen]);

  /** Stable progress emitter — never put this in media-effect deps. */
  const emitProgress = useCallback((t: number, d: number) => {
    const cb = onProgressRef.current;
    if (!cb) return;
    const now = Date.now();
    if (now - lastProgressEmit.current < progressIntervalRef.current) return;
    lastProgressEmit.current = now;
    cb({
      currentTime: t,
      duration: d,
      ratio: d > 0 ? Math.min(1, t / d) : 0,
      playing: playingRef.current,
    });
  }, []);

  const getTime = useCallback((): number => {
    const e = engineRef.current;
    try {
      if (e === "file" && videoRef.current) return videoRef.current.currentTime || 0;
      if (e === "youtube" && apiRef.current?.getCurrentTime)
        return apiRef.current.getCurrentTime() || 0;
    } catch {
      /* ignore */
    }
    return timeRef.current;
  }, []);

  const getDuration = useCallback((): number => {
    const e = engineRef.current;
    try {
      if (e === "file" && videoRef.current) return videoRef.current.duration || 0;
      if (e === "youtube" && apiRef.current?.getDuration)
        return apiRef.current.getDuration() || 0;
    } catch {
      /* ignore */
    }
    return durationRef.current;
  }, []);

  const play = useCallback(async () => {
    const e = engineRef.current;
    try {
      if (e === "file" && videoRef.current) {
        await videoRef.current.play();
        setPlaying(true);
        return;
      }
      if (e === "youtube" && apiRef.current?.playVideo) {
        apiRef.current.playVideo();
        setPlaying(true);
        return;
      }
      if (e === "vimeo" && apiRef.current?.play) {
        await apiRef.current.play();
        setPlaying(true);
      }
    } catch {
      /* autoplay blocked etc. */
    }
  }, []);

  const pause = useCallback(async () => {
    const e = engineRef.current;
    try {
      if (e === "file" && videoRef.current) {
        videoRef.current.pause();
        setPlaying(false);
        return;
      }
      if (e === "youtube" && apiRef.current?.pauseVideo) {
        apiRef.current.pauseVideo();
        setPlaying(false);
        return;
      }
      if (e === "vimeo" && apiRef.current?.pause) {
        await apiRef.current.pause();
        setPlaying(false);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const playRef = useRef(play);
  const pauseRef = useRef(pause);
  playRef.current = play;
  pauseRef.current = pause;

  const togglePlay = useCallback(async () => {
    bumpChrome();
    if (playingRef.current) await pauseRef.current();
    else await playRef.current();
  }, [bumpChrome]);

  const seekTo = useCallback(
    (seconds: number) => {
      bumpChrome();
      const d = getDuration() || durationRef.current;
      const t = Math.max(0, Math.min(d || seconds, seconds));
      setTime(t);
      timeRef.current = t;
      const e = engineRef.current;
      try {
        if (e === "file" && videoRef.current) {
          videoRef.current.currentTime = t;
        } else if (e === "youtube" && apiRef.current?.seekTo) {
          apiRef.current.seekTo(t, true);
        } else if (e === "vimeo" && apiRef.current?.setCurrentTime) {
          void apiRef.current.setCurrentTime(t);
        }
      } catch {
        /* ignore */
      }
    },
    [bumpChrome, getDuration],
  );

  /**
   * Seek once after ready when startAt is set (resume mid-lesson).
   * Fully ref-based so media useEffects never re-subscribe on parent re-renders.
   */
  const applyResume = useCallback(() => {
    if (didResumeRef.current) return;
    didResumeRef.current = true;
    const at = startAtRef.current;
    const e = engineRef.current;
    const d =
      e === "file" && videoRef.current
        ? videoRef.current.duration || durationRef.current
        : durationRef.current;

    if (at >= 3) {
      const target = d > 0 && Number.isFinite(d) ? Math.min(at, Math.max(0, d - 1)) : at;
      try {
        if (e === "file" && videoRef.current) {
          videoRef.current.currentTime = target;
        } else if (e === "youtube" && apiRef.current?.seekTo) {
          apiRef.current.seekTo(target, true);
        } else if (e === "vimeo" && apiRef.current?.setCurrentTime) {
          void apiRef.current.setCurrentTime(target);
        }
      } catch {
        /* ignore */
      }
      setTime(target);
      timeRef.current = target;
      showFlash(`Resumed ${fmt(target)}`);
    }

    if (autoplayRef.current) {
      window.setTimeout(() => {
        void playRef.current();
      }, 200);
    }
  }, [showFlash]);

  const applyResumeRef = useRef(applyResume);
  applyResumeRef.current = applyResume;
  const emitProgressRef = useRef(emitProgress);
  emitProgressRef.current = emitProgress;

  const seekBy = useCallback(
    (delta: number) => {
      const now = getTime();
      seekTo(now + delta);
      setSeekFlash({ side: delta > 0 ? "right" : "left", seconds: Math.abs(delta) });
      if (seekFlashTimer.current) window.clearTimeout(seekFlashTimer.current);
      seekFlashTimer.current = window.setTimeout(() => setSeekFlash(null), 700);
    },
    [getTime, seekTo],
  );

  const seekRatio = useCallback(
    (ratio: number) => {
      const d = getDuration() || durationRef.current;
      seekTo(Math.max(0, Math.min(1, ratio)) * d);
    },
    [getDuration, seekTo],
  );

  const setPlaybackRate = useCallback(
    (r: number) => {
      bumpChrome();
      setRate(r);
      rateRef.current = r;
      const e = engineRef.current;
      try {
        if (e === "file" && videoRef.current) {
          videoRef.current.playbackRate = r;
        } else if (e === "youtube" && apiRef.current?.setPlaybackRate) {
          apiRef.current.setPlaybackRate(r);
        } else if (e === "vimeo" && apiRef.current?.setPlaybackRate) {
          void apiRef.current.setPlaybackRate(r);
        }
      } catch {
        /* ignore */
      }
      showFlash(`${r}×`);
      setSpeedOpen(false);
    },
    [bumpChrome, showFlash],
  );

  const cycleSpeed = useCallback(
    (dir: 1 | -1) => {
      const idx = SPEEDS.indexOf(rateRef.current as (typeof SPEEDS)[number]);
      const i = idx >= 0 ? idx : 2;
      const next = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + dir))];
      setPlaybackRate(next);
    },
    [setPlaybackRate],
  );

  const applyVolume = useCallback(
    (v: number) => {
      bumpChrome();
      const next = Math.max(0, Math.min(1, v));
      setVolume(next);
      const mute = next === 0;
      setMuted(mute);
      mutedRef.current = mute;
      if (next > 0) lastVol.current = next;
      const e = engineRef.current;
      try {
        if (e === "file" && videoRef.current) {
          videoRef.current.volume = next;
          videoRef.current.muted = mute;
        } else if (e === "youtube" && apiRef.current) {
          apiRef.current.setVolume?.(next * 100);
          if (mute) apiRef.current.mute?.();
          else apiRef.current.unMute?.();
        } else if (e === "vimeo" && apiRef.current) {
          void apiRef.current.setVolume?.(next);
          void apiRef.current.setMuted?.(mute);
        }
      } catch {
        /* ignore */
      }
    },
    [bumpChrome],
  );

  const toggleMute = useCallback(() => {
    bumpChrome();
    const next = !mutedRef.current;
    setMuted(next);
    mutedRef.current = next;
    const e = engineRef.current;
    try {
      if (e === "file" && videoRef.current) {
        videoRef.current.muted = next;
        if (!next && videoRef.current.volume === 0) {
          videoRef.current.volume = lastVol.current || 1;
          setVolume(lastVol.current || 1);
        }
      } else if (e === "youtube" && apiRef.current) {
        if (next) apiRef.current.mute();
        else {
          apiRef.current.unMute();
          apiRef.current.setVolume?.(lastVol.current * 100);
        }
      } else if (e === "vimeo" && apiRef.current?.setMuted) {
        void apiRef.current.setMuted(next);
      }
    } catch {
      /* ignore */
    }
    showFlash(next ? "Muted" : "Sound on");
  }, [bumpChrome, showFlash]);

  const togglePip = useCallback(async () => {
    bumpChrome();
    if (secure) return; // picture-in-picture would lift the video out from under the watermark
    const e = engineRef.current;
    try {
      if (e === "file" && videoRef.current) {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
          setPipOn(false);
        } else if (document.pictureInPictureEnabled) {
          await videoRef.current.requestPictureInPicture();
          setPipOn(true);
        } else {
          onPopOut?.();
        }
        return;
      }
    } catch {
      /* browser refused PiP */
    }
    onPopOut?.();
  }, [bumpChrome, onPopOut, secure]);

  const toggleFs = useCallback(async () => {
    bumpChrome();
    const el = rootRef.current;
    if (!el) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const doc = document as any;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const node = el as any;
      if (!document.fullscreenElement && !doc.webkitFullscreenElement) {
        if (el.requestFullscreen) await el.requestFullscreen();
        else if (node.webkitRequestFullscreen) node.webkitRequestFullscreen();
        else {
          const v = videoRef.current as HTMLVideoElement & {
            webkitEnterFullscreen?: () => void;
          } | null;
          v?.webkitEnterFullscreen?.();
        }
        setFs(true);
        showFlash("Fullscreen");
      } else {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (doc.webkitExitFullscreen) doc.webkitExitFullscreen();
        setFs(false);
      }
    } catch {
      /* ignore */
    }
  }, [bumpChrome, showFlash]);

  /* Keyboard shortcuts when player focused / hovered */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const root = rootRef.current;
      if (!root) return;
      const active = document.activeElement;
      const tag = (active?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea" || (active as HTMLElement)?.isContentEditable) {
        return;
      }
      // Only when player is focused, contains focus, or is hovered / in fullscreen
      const inPlayer =
        root.contains(active) ||
        document.activeElement === root ||
        root.matches(":hover") ||
        document.fullscreenElement === root;
      if (!inPlayer && document.fullscreenElement !== root) return;

      const key = e.key;
      const lower = key.toLowerCase();

      if (
        key === " " ||
        lower === "k" ||
        lower === "f" ||
        lower === "m" ||
        lower === "j" ||
        lower === "l" ||
        key === "ArrowLeft" ||
        key === "ArrowRight" ||
        key === "ArrowUp" ||
        key === "ArrowDown" ||
        key === "<" ||
        key === ">" ||
        key === "," ||
        key === "." ||
        (key >= "0" && key <= "9")
      ) {
        e.preventDefault();
        e.stopPropagation();
      }

      if (key === " " || lower === "k") void togglePlay();
      else if (lower === "f") void toggleFs();
      else if (lower === "m") toggleMute();
      else if (lower === "i") void togglePip();
      else if (lower === "j" || key === "ArrowLeft") seekBy(-SKIP);
      else if (lower === "l" || key === "ArrowRight") seekBy(SKIP);
      else if (key === "ArrowUp") applyVolume((mutedRef.current ? 0 : volumeRef.current) + 0.05);
      else if (key === "ArrowDown") applyVolume((mutedRef.current ? 0 : volumeRef.current) - 0.05);
      else if (key === "<" || key === ",") cycleSpeed(-1);
      else if (key === ">" || key === ".") cycleSpeed(1);
      else if (key >= "0" && key <= "9") {
        const d = getDuration();
        if (d > 0) seekTo((Number(key) / 10) * d);
      } else if (key === "Home") seekTo(0);
      else if (key === "End") seekTo(getDuration());
    }

    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [togglePlay, toggleFs, toggleMute, togglePip, applyVolume, seekBy, cycleSpeed, getDuration, seekTo]);

  useEffect(() => {
    const fn = () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const doc = document as any;
      setFs(!!(document.fullscreenElement || doc.webkitFullscreenElement));
    };
    document.addEventListener("fullscreenchange", fn);
    document.addEventListener("webkitfullscreenchange", fn as EventListener);
    return () => {
      document.removeEventListener("fullscreenchange", fn);
      document.removeEventListener("webkitfullscreenchange", fn as EventListener);
    };
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const enter = () => setPipOn(true);
    const leave = () => setPipOn(false);
    v.addEventListener("enterpictureinpicture", enter);
    v.addEventListener("leavepictureinpicture", leave);
    return () => {
      v.removeEventListener("enterpictureinpicture", enter);
      v.removeEventListener("leavepictureinpicture", leave);
    };
  }, [engine, url]);

  /* destroy API on change */
  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      try {
        apiRef.current?.destroy?.();
      } catch {
        /* ignore */
      }
      apiRef.current = null;
    };
  }, [url, engine]);

  /* ---------- FILE / HLS ---------- */
  useEffect(() => {
    if (engine !== "file" || (!url && !secure && !driveStream)) return;
    const el = videoRef.current;
    if (!el) return;

    setError(null);
    setLevels([]);
    setQuality(-1);
    setActiveLevel(-1);
    setBuffering(true);
    setReady(false);
    setPlaying(false);
    setTime(0);
    setDuration(0);
    setRate(1);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let hls: any = null;
    let cancelled = false;

    /* ---- Drive stream: ask for a short-lived URL, play it, keep it fresh ---- */
    let driveUrl = "";
    let driveTimer: number | null = null;
    let swapTimer: number | null = null;
    let pendingUrl: string | null = null;
    let driveTries = 0;
    const clearDriveTimers = () => {
      if (driveTimer) window.clearTimeout(driveTimer);
      if (swapTimer) window.clearTimeout(swapTimer);
      driveTimer = null;
      swapTimer = null;
    };
    const applyDriveUrl = (next: string) => {
      if (!el) return;
      const t = el.currentTime || 0;
      const wasPlaying = !el.paused && !el.ended;
      driveUrl = next;
      pendingUrl = null;
      el.src = next;
      const resume = () => {
        el.removeEventListener("loadedmetadata", resume);
        try {
          if (t > 0) el.currentTime = t;
          if (wasPlaying) void el.play().catch(() => undefined);
        } catch {
          /* ignore */
        }
      };
      el.addEventListener("loadedmetadata", resume);
    };
    const scheduleDrive = (seconds: number) => {
      if (driveTimer) window.clearTimeout(driveTimer);
      driveTimer = window.setTimeout(() => void refreshDrive(), Math.max(60, seconds) * 1000);
    };
    // Re-checks access and gets a fresh token. A playing video keeps its old URL until the next pause (or ~10
    // minutes, whichever comes first) so the refresh never interrupts a lesson.
    async function refreshDrive() {
      if (cancelled || !lessonId) return;
      const r = await fetchDriveStream(lessonId);
      if (cancelled) return;
      if (!r.ok) {
        if (r.status === 401 || r.status === 403) {
          try {
            el?.pause();
          } catch {
            /* ignore */
          }
          setError(r.message);
          setBuffering(false);
          return;
        }
        scheduleDrive(30);
        return;
      }
      if (!el || el.paused) applyDriveUrl(r.session.url);
      else {
        pendingUrl = r.session.url;
        if (swapTimer) window.clearTimeout(swapTimer);
        swapTimer = window.setTimeout(() => {
          if (pendingUrl) applyDriveUrl(pendingUrl);
        }, Math.round(r.session.refreshInSeconds * 0.1) * 1000);
      }
      scheduleDrive(r.session.refreshInSeconds);
    }
    const onPausedSwap = () => {
      if (pendingUrl) applyDriveUrl(pendingUrl);
    };
    // The element reported an error: tokens may have expired while the tab slept, or Drive is busy.
    async function driveRecover() {
      if (cancelled || !lessonId) return;
      if (driveTries < 2) {
        driveTries++;
        await new Promise((res) => window.setTimeout(res, 1500 * driveTries));
        if (cancelled) return;
        const r = await fetchDriveStream(lessonId);
        if (cancelled) return;
        if (r.ok) {
          applyDriveUrl(r.session.url);
          scheduleDrive(r.session.refreshInSeconds);
          return;
        }
        setError(r.message);
        setBuffering(false);
        return;
      }
      const msg = await explainDriveStreamError(driveUrl);
      if (cancelled) return;
      setError(msg === "token_expired" ? "This video could not be played. Reload the page and try again." : msg);
      setBuffering(false);
    }

    async function wire() {
      if (!el) return;
      if (driveStream && lessonId) {
        const r = await fetchDriveStream(lessonId);
        if (cancelled) return;
        if (!r.ok) {
          setError(r.message);
          setBuffering(false);
          return;
        }
        el.preload = "metadata";
        applyDriveUrl(r.session.url);
        scheduleDrive(r.session.refreshInSeconds);
        el.playbackRate = rateRef.current;
        return;
      }
      if (secure && lessonId) {
        // Always hls.js, never the browser's native HLS: only hls.js can put
        // the token on each request. (iPhone Safari supports it via Managed
        // Media Source from iOS 17.1; older iOS is told to update.)
        const r = await fetchLessonStream(lessonId);
        if (cancelled) return;
        if (!r.ok) {
          setError(r.message);
          setBuffering(false);
          return;
        }
        try {
          const Hls = await loadHlsJs();
          if (cancelled) return;
          if (!Hls?.isSupported()) {
            setError("This browser can't play protected video. Please update it, or use a recent Chrome, Edge, Firefox or Safari.");
            setBuffering(false);
            return;
          }
          secureRef.current = startSecureHls({
            Hls,
            video: el,
            lessonId,
            session: r.session,
            startHeight: 480,
            onLevels: setLevels,
            onLevelSwitch: setActiveLevel,
            onError: (m) => {
              setError(m);
              setBuffering(false);
            },
          });
        } catch {
          setError("This video could not be played");
          setBuffering(false);
        }
        el.playbackRate = rateRef.current;
        return;
      }
      if (isHls(url)) {
        /* Always try hls.js first, exactly like the "secure" branch above —
           never gate this on canPlayType("application/vnd.apple.mpegurl").
           Some Chromium builds answer "maybe" for that MIME type without
           being able to decode it at all, which skipped hls.js entirely and
           handed the raw manifest to a native <video> that cannot play it.
           Hls.isSupported() (real MediaSource Extensions support) is the
           correct test, and it is what decides the fallback below. */
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const w = window as any;
          if (!w.Hls) {
            await new Promise<void>((res, rej) => {
              const s = document.createElement("script");
              s.src = "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js";
              s.onload = () => res();
              s.onerror = () => rej();
              document.head.appendChild(s);
            });
          }
          if (cancelled) return;
          if (w.Hls?.isSupported()) {
            hls = new w.Hls({ enableWorker: true });
            hls.loadSource(bustHlsUrl(url));
            hls.attachMedia(el);
          } else {
            // No MediaSource Extensions at all — genuinely native-HLS-only territory
            // (old iOS Safari). Nothing else can serve this URL.
            el.src = url;
          }
        } catch {
          el.src = url;
        }
      } else {
        el.src = url;
      }
      el.playbackRate = rateRef.current;
    }
    void wire();

    let resumed = false;
    const tryResume = () => {
      if (resumed || cancelled) return;
      if (!el.duration || !Number.isFinite(el.duration)) return;
      resumed = true;
      setDuration(el.duration || 0);
      durationRef.current = el.duration || 0;
      setReady(true);
      setBuffering(false);
      applyResumeRef.current();
    };
    const onMeta = () => {
      setDuration(el.duration || 0);
      durationRef.current = el.duration || 0;
      setReady(true);
      setBuffering(false);
      tryResume();
    };
    const onTime = () => {
      const t = el.currentTime || 0;
      const d = el.duration || 0;
      setTime(t);
      timeRef.current = t;
      if (d > 0) {
        setDuration(d);
        durationRef.current = d;
      }
      emitProgressRef.current(t, d);
    };
    const onBuf = () => {
      try {
        const b = el.buffered;
        if (b.length) setBuffered(b.end(b.length - 1));
      } catch {
        /* ignore */
      }
    };
    const onPlay = () => {
      setPlaying(true);
      setBuffering(false);
    };
    const onPause = () => setPlaying(false);
    const onWait = () => setBuffering(true);
    const onCan = () => {
      driveTries = 0;
      setBuffering(false);
      tryResume();
    };
    const onEnd = () => {
      setPlaying(false);
      setChromeOn(true);
      onEndedRef.current?.();
    };
    const onErr = () => {
      if (driveStream) {
        void driveRecover();
        return;
      }
      setError("This video could not be played");
      setBuffering(false);
    };

    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("progress", onBuf);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("waiting", onWait);
    el.addEventListener("canplay", onCan);
    el.addEventListener("ended", onEnd);
    el.addEventListener("error", onErr);
    if (driveStream) el.addEventListener("pause", onPausedSwap);

    return () => {
      cancelled = true;
      clearDriveTimers();
      el.removeEventListener("pause", onPausedSwap);
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("progress", onBuf);
      el.removeEventListener("play", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("waiting", onWait);
      el.removeEventListener("canplay", onCan);
      el.removeEventListener("ended", onEnd);
      el.removeEventListener("error", onErr);
      try {
        hls?.destroy?.();
      } catch {
        /* ignore */
      }
      secureRef.current?.destroy();
      secureRef.current = null;
      el.removeAttribute("src");
      el.load();
    };
    // Only re-init when media identity changes (never on parent re-render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, url, secure, driveStream, lessonId]);

  /* ---------- YOUTUBE ---------- */
  useEffect(() => {
    if (engine !== "youtube" || !url) return;
    const id = ytId(url);
    if (!id) {
      setError("Invalid YouTube link");
      return;
    }

    setError(null);
    setBuffering(true);
    setReady(false);
    let dead = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;

    function startPoll(player: {
      getCurrentTime: () => number;
      getDuration: () => number;
      getPlayerState: () => number;
    }) {
      if (pollRef.current) window.clearInterval(pollRef.current);
      pollRef.current = window.setInterval(() => {
        try {
          const t = player.getCurrentTime() || 0;
          const d = player.getDuration() || 0;
          setTime(t);
          timeRef.current = t;
          setDuration(d);
          durationRef.current = d;
          try {
            const frac =
              (player as { getVideoLoadedFraction?: () => number }).getVideoLoadedFraction?.() || 0;
            if (d > 0) setBuffered(frac * d);
          } catch {
            /* ignore */
          }
          emitProgressRef.current(t, d);
          const st = player.getPlayerState();
          // YT: 1 playing, 2 paused, 3 buffering, 0 ended
          if (st === 1) setPlaying(true);
          else if (st === 2 || st === 0) setPlaying(false);
          setBuffering(st === 3);
        } catch {
          /* ignore */
        }
      }, 250);
    }

    function create() {
      if (dead || !surfaceRef.current || !w.YT?.Player) return;
      surfaceRef.current.innerHTML = "";
      const host = document.createElement("div");
      host.id = `ytp-${uid}`;
      host.style.cssText = "width:100%;height:100%";
      surfaceRef.current.appendChild(host);

      new w.YT.Player(host, {
        videoId: id,
        width: "100%",
        height: "100%",
        playerVars: {
          autoplay: 0,
          controls: 0,
          disablekb: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          playsinline: 1,
          rel: 0,
          showinfo: 0,
          cc_load_policy: 0,
          origin: typeof window !== "undefined" ? window.location.origin : undefined,
        },
        events: {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          onReady: (e: { target: any }) => {
            if (dead) return;
            apiRef.current = e.target;
            const d = e.target.getDuration?.() || 0;
            setDuration(d);
            durationRef.current = d;
            setReady(true);
            setBuffering(false);
            try {
              e.target.setPlaybackRate?.(rateRef.current);
            } catch {
              /* ignore */
            }
            startPoll(e.target);
            applyResumeRef.current();
          },
          onStateChange: (e: { data: number }) => {
            if (e.data === 0) {
              setPlaying(false);
              setChromeOn(true);
              onEndedRef.current?.();
            }
            if (e.data === 1) setPlaying(true);
            if (e.data === 2) setPlaying(false);
            if (e.data === 3) setBuffering(true);
            if (e.data === 1 || e.data === 2) setBuffering(false);
          },
          onError: () => {
            setError("YouTube could not play this video");
            setBuffering(false);
          },
        },
      });
    }

    const prev = w.onYouTubeIframeAPIReady;
    w.onYouTubeIframeAPIReady = () => {
      try {
        prev?.();
      } catch {
        /* ignore */
      }
      create();
    };

    let pollLoad: number | undefined;
    if (w.YT?.Player) create();
    else if (!document.getElementById("ub-yt-api")) {
      const s = document.createElement("script");
      s.id = "ub-yt-api";
      s.src = "https://www.youtube.com/iframe_api";
      document.head.appendChild(s);
    } else {
      pollLoad = window.setInterval(() => {
        if (w.YT?.Player) {
          window.clearInterval(pollLoad);
          create();
        }
      }, 80);
    }

    return () => {
      dead = true;
      if (pollLoad) window.clearInterval(pollLoad);
      if (pollRef.current) window.clearInterval(pollRef.current);
      try {
        apiRef.current?.destroy?.();
      } catch {
        /* ignore */
      }
      apiRef.current = null;
      if (surfaceRef.current) surfaceRef.current.innerHTML = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, url, uid]);

  /* ---------- VIMEO ---------- */
  useEffect(() => {
    if (engine !== "vimeo" || !url) return;
    const id = vimeoId(url);
    if (!id) {
      setError("Invalid Vimeo link");
      return;
    }

    setError(null);
    setBuffering(true);
    setReady(false);
    let dead = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;

    async function create() {
      try {
        if (!w.Vimeo?.Player) {
          await new Promise<void>((res, rej) => {
            if (document.getElementById("ub-vimeo-api")) {
              const wait = window.setInterval(() => {
                if (w.Vimeo?.Player) {
                  window.clearInterval(wait);
                  res();
                }
              }, 40);
              return;
            }
            const s = document.createElement("script");
            s.id = "ub-vimeo-api";
            s.src = "https://player.vimeo.com/api/player.js";
            s.onload = () => res();
            s.onerror = () => rej();
            document.head.appendChild(s);
          });
        }
        if (dead || !surfaceRef.current) return;
        surfaceRef.current.innerHTML = "";
        const iframe = document.createElement("iframe");
        // Unlisted videos (vimeo.com/<id>/<hash>) only play with their hash.
        const hash = vimeoParts(url)?.hash;
        iframe.src = `https://player.vimeo.com/video/${id}?${hash ? `h=${hash}&` : ""}controls=0&title=0&byline=0&portrait=0&playsinline=1&dnt=1`;
        iframe.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0";
        iframe.allow = "autoplay; fullscreen; picture-in-picture";
        surfaceRef.current.appendChild(iframe);
        const player = new w.Vimeo.Player(iframe);
        apiRef.current = player;
        const d = await player.getDuration();
        if (dead) return;
        setDuration(d || 0);
        durationRef.current = d || 0;
        setReady(true);
        setBuffering(false);
        try {
          await player.setPlaybackRate(rateRef.current);
        } catch {
          /* ignore */
        }
        applyResumeRef.current();
        player.on("timeupdate", (data: { seconds: number; duration?: number; percent?: number }) => {
          const t = data.seconds || 0;
          const d = data.duration || durationRef.current;
          setTime(t);
          timeRef.current = t;
          if (d > 0) {
            setDuration(d);
            durationRef.current = d;
          }
          if (typeof data.percent === "number" && d > 0) setBuffered(Math.min(d, d * (data.percent / 100) + t));
          emitProgressRef.current(t, d);
        });
        player.on("progress", (data: { seconds?: number; duration?: number; percent?: number }) => {
          const d = data.duration || durationRef.current;
          if (d > 0 && typeof data.percent === "number") setBuffered((data.percent / 100) * d);
          else if (d > 0 && typeof data.seconds === "number") setBuffered(data.seconds);
        });
        player.on("play", () => {
          setPlaying(true);
          setBuffering(false);
        });
        player.on("pause", () => setPlaying(false));
        player.on("ended", () => {
          setPlaying(false);
          setChromeOn(true);
          onEndedRef.current?.();
        });
        player.on("bufferstart", () => setBuffering(true));
        player.on("bufferend", () => setBuffering(false));
      } catch {
        if (!dead) {
          setError("Vimeo could not play this video");
          setBuffering(false);
        }
      }
    }
    void create();

    return () => {
      dead = true;
      try {
        apiRef.current?.destroy?.();
      } catch {
        /* ignore */
      }
      apiRef.current = null;
      if (surfaceRef.current) surfaceRef.current.innerHTML = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, url]);

  if (!engine) {
    return (
      <div
        className={cn(
          "flex aspect-video items-center justify-center rounded-2xl border border-line bg-[#0c0c0e] text-white/60",
          className,
        )}
      >
        <div className="text-center">
          <PlaySolid className="mx-auto size-9 opacity-50" />
          <p className="mt-2 text-sm font-semibold">No media for this lesson</p>
        </div>
      </div>
    );
  }

  const progress = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;
  const bufferedPct =
    duration > 0 ? Math.max(progress, Math.min(100, (buffered / duration) * 100)) : 0;
  const showPip = !secure && (engine === "file" || !!onPopOut);

  /* ── Compact mini chrome: play / pause / mute / close only ─────────── */
  if (compact) {
    return (
      <div
        ref={rootRef}
        tabIndex={0}
        className={cn(
          "ub-player ub-player--mini relative isolate overflow-hidden outline-none",
          "bg-[#050508] aspect-video w-full touch-manipulation select-none",
          className,
        )}
        role="application"
        aria-label={title || "Mini player"}
        onContextMenu={secure ? (e) => e.preventDefault() : undefined}
      >
        <div className="absolute inset-0">
          {engine === "file" ? (
            <video
              ref={videoRef}
              className="absolute inset-0 size-full object-contain"
              playsInline
              poster={posterUrl || undefined}
              muted={muted}
              controls={false}
              disablePictureInPicture
              controlsList={secure ? "nodownload noremoteplayback" : undefined}
              disableRemotePlayback={secure || undefined}
            />
          ) : (
            <div
              ref={surfaceRef}
              className="pointer-events-none absolute inset-0 overflow-hidden [&_iframe]:pointer-events-none [&_iframe]:!size-full"
            />
          )}
        </div>

        {secure && watermark ? <SecureWatermark text={watermark} /> : null}

        {posterUrl && !ready && !error && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={posterUrl}
            alt=""
            className="pointer-events-none absolute inset-0 size-full object-cover opacity-70"
          />
        )}

        {/* Soft bottom gradient always for control readability */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/90 to-transparent" />

        {/* Tap video body to toggle play */}
        <button
          type="button"
          className="absolute inset-0 z-[4] border-0 bg-transparent"
          aria-label={playing ? "Pause" : "Play"}
          onClick={(e) => {
            e.stopPropagation();
            void togglePlay();
          }}
        />

        {buffering && !error && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <Loader2 className="size-7 animate-spin text-white/90" />
          </div>
        )}

        {error && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/80 px-3 text-center">
            <p className="text-[11px] font-semibold text-white">{error}</p>
          </div>
        )}

        {/* Thin progress line only (no scrub handle) */}
        <div className="pointer-events-none absolute inset-x-0 bottom-[2.65rem] z-20 h-0.5 bg-white/15">
          <div
            className="h-full bg-[var(--color-learn)] transition-[width] duration-150"
            style={{ width: `${progress}%` }}
          />
        </div>

        {/* Minimal controls: play · mute · expand · close */}
        <div
          className="absolute inset-x-0 bottom-0 z-30 flex items-center gap-0.5 px-1.5 pb-1.5 pt-1"
          onClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            title={playing ? "Pause" : "Play"}
            aria-label={playing ? "Pause" : "Play"}
            onClick={() => void togglePlay()}
            className="flex size-9 items-center justify-center rounded-full text-white hover:bg-white/15 active:scale-95"
          >
            {playing ? (
              <PauseSolid className="size-4" />
            ) : (
              <PlaySolid className="size-4" />
            )}
          </button>
          <button
            type="button"
            title={muted ? "Unmute" : "Mute"}
            aria-label={muted ? "Unmute" : "Mute"}
            onClick={toggleMute}
            className="flex size-9 items-center justify-center rounded-full text-white hover:bg-white/15 active:scale-95"
          >
            {muted ? <VolumeOff className="size-4" /> : <VolumeHigh className="size-4" />}
          </button>
          <span className="ml-0.5 min-w-0 flex-1 truncate text-[10px] font-semibold text-white/70">
            {fmt(time)}
            {duration > 0 ? (
              <span className="text-white/40"> / {fmt(duration)}</span>
            ) : null}
          </span>
          {onExpand ? (
            <button
              type="button"
              title="Open course"
              aria-label="Open full course"
              onClick={onExpand}
              className="flex size-9 items-center justify-center rounded-full text-white hover:bg-white/15 active:scale-95"
            >
              <FullscreenEnter className="size-3.5" />
            </button>
          ) : null}
          {onClose ? (
            <button
              type="button"
              title="Close"
              aria-label="Close mini player"
              onClick={onClose}
              className="flex size-9 items-center justify-center rounded-full text-white hover:bg-white/15 active:scale-95"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  /* ── Full player — YouTube / Netflix / LMS chrome ──────────────────── */
  const chromeVisible = chromeOn || !playing;

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      className={cn(
        "ub-player group/player relative isolate overflow-hidden outline-none",
        "bg-black aspect-video w-full touch-manipulation select-none",
        fs ? "rounded-none" : "rounded-2xl",
        "focus-visible:ring-2 focus-visible:ring-[var(--color-learn)]",
        className,
      )}
      onMouseMove={bumpChrome}
      onTouchStart={bumpChrome}
      onFocus={bumpChrome}
      onClick={() => rootRef.current?.focus()}
      role="application"
      aria-label={title || "Video player"}
      aria-keyshortcuts="Space K F M I ArrowLeft ArrowRight J L"
      onContextMenu={secure ? (e) => e.preventDefault() : undefined}
    >
      <div className="absolute inset-0">
        {engine === "file" ? (
          <video
            ref={videoRef}
            className="absolute inset-0 size-full object-contain"
            playsInline
            poster={posterUrl || undefined}
            muted={muted}
            controls={false}
            disablePictureInPicture={secure || undefined}
            controlsList={secure ? "nodownload noremoteplayback" : undefined}
            disableRemotePlayback={secure || undefined}
            onDoubleClick={(e) => {
              e.stopPropagation();
              void toggleFs();
            }}
          />
        ) : (
          <div
            ref={surfaceRef}
            className="pointer-events-none absolute inset-0 overflow-hidden [&_iframe]:pointer-events-none [&_iframe]:!size-full"
          />
        )}
      </div>

      {secure && watermark ? <SecureWatermark text={watermark} /> : null}

      {posterUrl && !ready && !error && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={posterUrl}
          alt=""
          className="pointer-events-none absolute inset-0 size-full object-cover opacity-80"
        />
      )}

      {/* Cover YouTube/Vimeo's own play mark so only our chrome shows. */}
      <div
        className={cn(
          "pointer-events-none absolute inset-0 z-[6] bg-black/30 transition-opacity duration-300",
          chromeVisible ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 z-[7] h-28 bg-gradient-to-b from-black/80 to-transparent transition-opacity duration-300",
          chromeVisible ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 z-[7] h-36 bg-gradient-to-t from-black/85 to-transparent transition-opacity duration-300",
          chromeVisible ? "opacity-100" : "opacity-0",
        )}
      />

      <button
        type="button"
        className="absolute top-0 bottom-16 left-0 z-[5] w-1/3 cursor-pointer border-0 bg-transparent"
        aria-label="Back 10 seconds"
        onDoubleClick={(e) => {
          e.stopPropagation();
          seekBy(-SKIP);
        }}
        onClick={(e) => {
          e.stopPropagation();
          void togglePlay();
        }}
      />
      <button
        type="button"
        className="absolute top-0 bottom-16 right-0 z-[5] w-1/3 cursor-pointer border-0 bg-transparent"
        aria-label="Forward 10 seconds"
        onDoubleClick={(e) => {
          e.stopPropagation();
          seekBy(SKIP);
        }}
        onClick={(e) => {
          e.stopPropagation();
          void togglePlay();
        }}
      />
      <button
        type="button"
        className="absolute top-0 bottom-16 left-1/3 right-1/3 z-[5] cursor-pointer border-0 bg-transparent"
        aria-label={playing ? "Pause" : "Play"}
        onClick={(e) => {
          e.stopPropagation();
          void togglePlay();
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          void toggleFs();
        }}
      />

      {/* Centre transport — Netflix / YouTube: −10 · PLAY · +10 */}
      {chromeVisible && !error && !buffering && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-8 sm:gap-12">
          <button
            type="button"
            className="pointer-events-auto flex size-14 items-center justify-center rounded-full text-white transition hover:bg-white/15 active:scale-95 sm:size-16"
            aria-label="Back 10 seconds"
            title="Back 10 seconds (J)"
            onClick={(e) => {
              e.stopPropagation();
              seekBy(-SKIP);
            }}
          >
            <SkipBack10 className="size-11 sm:size-12" />
          </button>
          <button
            type="button"
            className="pointer-events-auto flex size-[4.25rem] items-center justify-center rounded-full bg-white/18 text-white ring-1 ring-white/35 backdrop-blur-sm transition hover:bg-white/28 hover:scale-105 active:scale-95 sm:size-[5.25rem]"
            aria-label={playing ? "Pause" : "Play"}
            title={playing ? "Pause (K)" : "Play (K)"}
            onClick={(e) => {
              e.stopPropagation();
              void togglePlay();
            }}
          >
            {playing ? (
              <PauseSolid className="size-9 sm:size-10" />
            ) : (
              <PlaySolid className="size-9 ml-1 sm:size-10" />
            )}
          </button>
          <button
            type="button"
            className="pointer-events-auto flex size-14 items-center justify-center rounded-full text-white transition hover:bg-white/15 active:scale-95 sm:size-16"
            aria-label="Forward 10 seconds"
            title="Forward 10 seconds (L)"
            onClick={(e) => {
              e.stopPropagation();
              seekBy(SKIP);
            }}
          >
            <SkipForward10 className="size-11 sm:size-12" />
          </button>
        </div>
      )}

      {buffering && !error && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
          <Loader2 className="size-10 animate-spin text-white/90" />
        </div>
      )}

      {error && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/75 px-6 text-center">
          <p className="text-sm font-semibold text-white">{error}</p>
        </div>
      )}

      {seekFlash && (
        <div
          className={cn(
            "pointer-events-none absolute top-1/2 z-30 flex -translate-y-1/2 flex-col items-center gap-1 rounded-2xl bg-black/55 px-5 py-3 text-white backdrop-blur-sm",
            seekFlash.side === "left" ? "left-[12%]" : "right-[12%]",
          )}
        >
          {seekFlash.side === "left" ? (
            <SkipBack10 className="size-8" />
          ) : (
            <SkipForward10 className="size-8" />
          )}
          <span className="text-[12px] font-bold tabular-nums">
            {seekFlash.side === "left" ? "−" : "+"}
            {seekFlash.seconds}s
          </span>
        </div>
      )}

      {flash && !seekFlash && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/70 px-4 py-2 text-sm font-bold text-white backdrop-blur-sm">
          {flash}
        </div>
      )}

      {/* Top: title left, settings right — Netflix / YouTube. */}
      <div
        className={cn(
          "absolute top-0 inset-x-0 z-[25] flex items-center gap-2 px-3 py-2.5 transition-all duration-300 ease-out",
          chromeVisible ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0",
        )}
      >
        {title ? (
          <p className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white drop-shadow-sm sm:text-[14px]">
            {title}
          </p>
        ) : (
          <span className="flex-1" />
        )}
        <CtrlBtn
          label="Playback speed"
          onClick={() => {
            bumpChrome();
            setSpeedOpen((v) => !v);
          }}
        >
          <Gear className="size-[18px]" />
        </CtrlBtn>
      </div>

      {/* YouTube thin progress when chrome is hidden. */}
      {!chromeVisible && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] bg-white/15">
          <div
            className="absolute inset-y-0 left-0 bg-white/35"
            style={{ width: `${bufferedPct}%` }}
          />
          <div
            className="absolute inset-y-0 left-0 bg-[var(--color-learn)]"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      <div
        className={cn(
          "absolute inset-x-0 bottom-0 z-30 px-3 pb-2.5 pt-8 transition-all duration-300 ease-out",
          chromeVisible
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-4 opacity-0",
        )}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div
          className={cn(
            "group/scrub relative mb-1.5 cursor-pointer rounded-full bg-white/25 transition-[height] duration-150",
            scrubHover ? "h-1.5" : "h-[3px]",
          )}
          onMouseEnter={() => setScrubHover(true)}
          onMouseLeave={() => setScrubHover(false)}
          onClick={(e) => {
            e.stopPropagation();
            const r = e.currentTarget.getBoundingClientRect();
            seekRatio((e.clientX - r.left) / r.width);
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            const bar = e.currentTarget;
            const move = (ev: PointerEvent) => {
              const r = bar.getBoundingClientRect();
              seekRatio((ev.clientX - r.left) / r.width);
            };
            const up = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
            const r = bar.getBoundingClientRect();
            seekRatio((e.clientX - r.left) / r.width);
          }}
        >
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-white/40"
            style={{ width: `${bufferedPct}%` }}
          />
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-[var(--color-learn)]"
            style={{ width: `${progress}%` }}
          />
          <div
            className={cn(
              "absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-white shadow-md transition-transform duration-150",
              scrubHover ? "scale-100" : "scale-0 group-hover/scrub:scale-100",
            )}
            style={{ left: `calc(${progress}% - 7px)` }}
          />
        </div>

        <div className="flex items-center gap-0.5 text-white">
          <div
            className="group/vol relative flex items-center"
            onMouseEnter={() => setVolOpen(true)}
            onMouseLeave={() => setVolOpen(false)}
          >
            <CtrlBtn label={muted ? "Unmute (M)" : "Mute (M)"} onClick={toggleMute}>
              {muted || volume === 0 ? (
                <VolumeOff className="size-[20px]" />
              ) : (
                <VolumeHigh className="size-[20px]" />
              )}
            </CtrlBtn>
            <div
              className={cn(
                "hidden overflow-hidden transition-[width,opacity] duration-150 sm:block",
                volOpen ? "w-[5.5rem] opacity-100" : "w-0 opacity-0",
              )}
            >
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                aria-label="Volume"
                className="ub-player-vol mx-1 h-1 w-20 cursor-pointer appearance-none rounded-full bg-white/30"
                onChange={(e) => applyVolume(Number(e.target.value))}
              />
            </div>
          </div>

          <span className="ml-1.5 text-[12px] font-semibold tabular-nums text-white/95">
            {fmt(time)}
            <span className="text-white/50"> / {fmt(duration)}</span>
          </span>

          <div className="relative ml-auto flex items-center">
            {secure && levels.length > 1 ? (
              <div className="relative">
                <CtrlBtn
                  label="Video quality"
                  onClick={() => {
                    bumpChrome();
                    setSpeedOpen(false);
                    setQualityOpen((v) => !v);
                  }}
                >
                  <Gear className="size-[18px]" />
                  <span className="px-0.5 text-[12px] font-bold tabular-nums">
                    {quality === -1
                      ? `Auto${activeLevel >= 0 && levels[activeLevel] ? ` · ${levels[activeLevel].label}` : ""}`
                      : levels[quality]?.label}
                  </span>
                </CtrlBtn>
                {qualityOpen && (
                  <div className="absolute right-0 bottom-full z-40 mb-2 min-w-[8rem] overflow-hidden rounded-lg bg-black/92 py-1 shadow-lg ring-1 ring-white/10 backdrop-blur-md">
                    {[{ index: -1, label: "Auto" }, ...[...levels].reverse()].map((l) => (
                      <button
                        key={l.index}
                        type="button"
                        onClick={() => {
                          setQuality(l.index);
                          secureRef.current?.setLevel(l.index);
                          setQualityOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[12px] font-semibold transition",
                          l.index === quality ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10",
                        )}
                      >
                        <span>{l.label}</span>
                        {l.index === quality ? <Check className="size-3 text-white/50" /> : null}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
            <div className="relative">
              <CtrlBtn
                label="Playback speed"
                onClick={() => {
                  bumpChrome();
                  setQualityOpen(false);
                  setSpeedOpen((v) => !v);
                }}
              >
                <span className="px-0.5 text-[13px] font-bold tabular-nums tracking-tight">
                  {rate === 1 ? "1×" : `${rate}×`}
                </span>
              </CtrlBtn>
              {speedOpen && (
                <div className="absolute right-0 bottom-full z-40 mb-2 min-w-[6.5rem] overflow-hidden rounded-lg bg-black/92 py-1 shadow-lg ring-1 ring-white/10 backdrop-blur-md">
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setPlaybackRate(s)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[12px] font-semibold transition",
                        s === rate
                          ? "bg-white/15 text-white"
                          : "text-white/80 hover:bg-white/10",
                      )}
                    >
                      <span>{s === 1 ? "Normal" : `${s}×`}</span>
                      {s === rate ? <Check className="size-3 text-white/50" /> : null}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {showPip ? (
              <CtrlBtn
                label={pipOn ? "Exit picture in picture (I)" : "Picture in picture (I)"}
                onClick={() => void togglePip()}
              >
                <Pip className="size-[18px]" />
              </CtrlBtn>
            ) : null}

            <CtrlBtn label={fs ? "Exit fullscreen (F)" : "Fullscreen (F)"} onClick={() => void toggleFs()}>
              {fs ? <FullscreenExit className="size-[20px]" /> : <FullscreenEnter className="size-[20px]" />}
            </CtrlBtn>
          </div>
        </div>
      </div>
    </div>
  );
}

function CtrlBtn({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="relative flex h-10 min-w-10 items-center justify-center gap-0.5 rounded-full px-1.5 text-white hover:bg-white/15 active:scale-95"
    >
      {children}
    </button>
  );
}
