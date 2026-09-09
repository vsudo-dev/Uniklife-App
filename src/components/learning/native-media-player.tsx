"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Gauge,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from "@/components/ui/icons";
import { detectVideoProvider, type VideoProvider } from "@/lib/lms";
import { cn } from "@/lib/utils";

type Props = {
  url: string;
  provider?: VideoProvider | null;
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
  return url.match(/vimeo\.com\/(?:video\/)?(\d+)/)?.[1] ?? null;
}

function isHls(url: string) {
  return /\.m3u8($|\?)/i.test(url);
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
 * Uniklife Learning player — full controls + keyboard shortcuts.
 * Space/K play · ←/→ or J/L seek · F fullscreen · M mute · </> speed
 */
export function NativeMediaPlayer({
  url,
  provider,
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

  const engine = url?.trim() ? resolveEngine(url, provider) : null;
  engineRef.current = engine;

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [fs, setFs] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [chromeOn, setChromeOn] = useState(true);
  const [buffering, setBuffering] = useState(!!url);
  const [error, setError] = useState<string | null>(null);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [scrubHover, setScrubHover] = useState(false);
  const [volume, setVolume] = useState(1);

  playingRef.current = playing;
  durationRef.current = duration;
  timeRef.current = time;
  rateRef.current = rate;
  mutedRef.current = muted;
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
      if (playingRef.current && !speedOpen) setChromeOn(false);
    }, 2800);
  }, [speedOpen]);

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
      showFlash(delta > 0 ? `+${delta}s` : `${delta}s`);
    },
    [getTime, seekTo, showFlash],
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

  const toggleMute = useCallback(() => {
    bumpChrome();
    const next = !mutedRef.current;
    setMuted(next);
    mutedRef.current = next;
    const e = engineRef.current;
    try {
      if (e === "file" && videoRef.current) videoRef.current.muted = next;
      else if (e === "youtube" && apiRef.current) {
        if (next) apiRef.current.mute();
        else apiRef.current.unMute();
      } else if (e === "vimeo" && apiRef.current?.setMuted) {
        void apiRef.current.setMuted(next);
      }
    } catch {
      /* ignore */
    }
    showFlash(next ? "Muted" : "Sound on");
  }, [bumpChrome, showFlash]);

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
      else if (lower === "j" || key === "ArrowLeft") seekBy(-SKIP);
      else if (lower === "l" || key === "ArrowRight") seekBy(SKIP);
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
  }, [togglePlay, toggleFs, toggleMute, seekBy, cycleSpeed, getDuration, seekTo]);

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
    if (engine !== "file" || !url) return;
    const el = videoRef.current;
    if (!el) return;

    setError(null);
    setBuffering(true);
    setReady(false);
    setPlaying(false);
    setTime(0);
    setDuration(0);
    setRate(1);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let hls: any = null;
    let cancelled = false;

    async function wire() {
      if (!el) return;
      if (isHls(url) && !el.canPlayType("application/vnd.apple.mpegurl")) {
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
            hls.loadSource(url);
            hls.attachMedia(el);
          } else el.src = url;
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
    const onPlay = () => {
      setPlaying(true);
      setBuffering(false);
    };
    const onPause = () => setPlaying(false);
    const onWait = () => setBuffering(true);
    const onCan = () => {
      setBuffering(false);
      tryResume();
    };
    const onEnd = () => {
      setPlaying(false);
      setChromeOn(true);
      onEndedRef.current?.();
    };
    const onErr = () => {
      setError("This video could not be played");
      setBuffering(false);
    };

    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("timeupdate", onTime);
    el.addEventListener("play", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("waiting", onWait);
    el.addEventListener("canplay", onCan);
    el.addEventListener("ended", onEnd);
    el.addEventListener("error", onErr);

    return () => {
      cancelled = true;
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("timeupdate", onTime);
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
      el.removeAttribute("src");
      el.load();
    };
    // Only re-init when media identity changes (never on parent re-render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, url]);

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
        iframe.src = `https://player.vimeo.com/video/${id}?controls=0&title=0&byline=0&portrait=0&playsinline=1&dnt=1`;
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
        player.on("timeupdate", (data: { seconds: number; duration?: number }) => {
          const t = data.seconds || 0;
          const d = data.duration || durationRef.current;
          setTime(t);
          timeRef.current = t;
          if (d > 0) {
            setDuration(d);
            durationRef.current = d;
          }
          emitProgressRef.current(t, d);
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
          <Play className="mx-auto size-9 opacity-50" />
          <p className="mt-2 text-sm font-semibold">No media for this lesson</p>
        </div>
      </div>
    );
  }

  const progress = duration > 0 ? Math.min(100, (time / duration) * 100) : 0;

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
            />
          ) : (
            <div
              ref={surfaceRef}
              className="pointer-events-none absolute inset-0 overflow-hidden [&_iframe]:pointer-events-none [&_iframe]:!size-full"
            />
          )}
        </div>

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
              <Pause className="size-4 fill-current" />
            ) : (
              <Play className="size-4 fill-current pl-0.5" />
            )}
          </button>
          <button
            type="button"
            title={muted ? "Unmute" : "Mute"}
            aria-label={muted ? "Unmute" : "Mute"}
            onClick={toggleMute}
            className="flex size-9 items-center justify-center rounded-full text-white hover:bg-white/15 active:scale-95"
          >
            {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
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
              <Maximize2 className="size-3.5" />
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

  /* ── Full player ───────────────────────────────────────────────────── */
  return (
    <div
      ref={rootRef}
      tabIndex={0}
      className={cn(
        "ub-player group/player relative isolate overflow-hidden rounded-2xl outline-none",
        "bg-[#050508] shadow-[0_20px_50px_-18px_rgb(0_0_0/0.55)]",
        "ring-1 ring-white/5",
        "aspect-video w-full touch-manipulation select-none",
        "focus-visible:ring-2 focus-visible:ring-[var(--color-learn)]",
        className,
      )}
      onMouseMove={bumpChrome}
      onTouchStart={bumpChrome}
      onFocus={bumpChrome}
      onClick={() => rootRef.current?.focus()}
      role="application"
      aria-label={title || "Video player"}
      aria-keyshortcuts="Space K F M ArrowLeft ArrowRight J L"
    >
      {/* Media */}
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

      {posterUrl && !ready && !error && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={posterUrl}
          alt=""
          className="pointer-events-none absolute inset-0 size-full object-cover opacity-80"
        />
      )}

      <div
        className={cn(
          "pointer-events-none absolute inset-0 transition-opacity duration-500 ease-out",
          "bg-gradient-to-t from-black via-black/20 to-black/50",
          chromeOn || !playing ? "opacity-100" : "opacity-0",
        )}
      />

      {/* Double-tap skip zones (TagMango / mobile-fluid) */}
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

      {!playing && !error && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void play();
          }}
          className="ub-player-play absolute top-1/2 left-1/2 z-20 flex size-[4.5rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#0a0a0b] shadow-[0_12px_40px_rgb(0_0_0/0.4)] transition duration-300 hover:scale-110 active:scale-95"
          aria-label="Play"
        >
          <Play className="size-8 fill-current pl-1" />
        </button>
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

      {flash && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/70 px-4 py-2 text-sm font-bold text-white backdrop-blur-sm">
          {flash}
        </div>
      )}

      {/* Top bar — keep Learning label + title + pop-out on the video */}
      <div
        className={cn(
          "absolute top-0 inset-x-0 z-20 flex items-start justify-between gap-2 p-3 transition-all duration-300 ease-out",
          chromeOn || !playing ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0",
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-lg bg-black/55 px-2.5 py-1 text-[10px] font-bold tracking-[0.08em] text-white/90 uppercase backdrop-blur-md">
            Learning
          </span>
          {title ? (
            <span className="max-w-[min(50vw,16rem)] truncate rounded-lg bg-black/40 px-2.5 py-1 text-[11px] font-semibold text-white/95 backdrop-blur-md sm:max-w-[20rem]">
              {title}
            </span>
          ) : null}
        </div>
        {onPopOut ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPopOut();
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-black/55 px-2.5 py-1.5 text-[11px] font-bold text-white backdrop-blur-md transition hover:bg-[var(--color-learn)]/90"
            title="Pop out mini player — keep watching while you browse"
            aria-label="Pop out mini player"
          >
            <PictureInPicture2 className="size-3.5" />
            <span className="hidden sm:inline">Pop out</span>
          </button>
        ) : null}
      </div>

      {/* Controls dock — fluid TagMango-style */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 z-30 px-3 pb-3.5 pt-12 transition-all duration-300 ease-out",
          chromeOn || !playing
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-5 opacity-0",
        )}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Scrubber */}
        <div
          className={cn(
            "group/scrub relative mb-3.5 cursor-pointer rounded-full bg-white/20 transition-[height] duration-200",
            scrubHover ? "h-2.5" : "h-1.5",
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
            /* Warm ramp — violet fought the new orange-red learn accent. */
            className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[var(--color-learn)] to-amber-400 shadow-[0_0_12px_color-mix(in_srgb,var(--color-learn)_55%,transparent)] transition-[width] duration-75 ease-linear"
            style={{ width: `${progress}%` }}
          />
          <div
            className={cn(
              "absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-white shadow-md ring-2 ring-[var(--color-learn)] transition-transform duration-150",
              scrubHover ? "scale-110" : "scale-90 group-hover/scrub:scale-100",
            )}
            style={{ left: `calc(${progress}% - 7px)` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-0.5 text-white sm:gap-1">
          <CtrlBtn label={playing ? "Pause (K)" : "Play (K)"} onClick={() => void togglePlay()}>
            {playing ? (
              <Pause className="size-[18px] fill-current" />
            ) : (
              <Play className="size-[18px] fill-current pl-0.5" />
            )}
          </CtrlBtn>

          <CtrlBtn label="Back 10s (J)" onClick={() => seekBy(-SKIP)}>
            <RotateCcw className="size-[17px]" />
            <span className="absolute -bottom-0.5 text-[8px] font-bold">10</span>
          </CtrlBtn>

          <CtrlBtn label="Forward 10s (L)" onClick={() => seekBy(SKIP)}>
            <RotateCw className="size-[17px]" />
            <span className="absolute -bottom-0.5 text-[8px] font-bold">10</span>
          </CtrlBtn>

          <CtrlBtn label={muted ? "Unmute (M)" : "Mute (M)"} onClick={toggleMute}>
            {muted ? <VolumeX className="size-[18px]" /> : <Volume2 className="size-[18px]" />}
          </CtrlBtn>

          {/* Volume slider (desktop) */}
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            aria-label="Volume"
            className="hidden w-20 accent-[var(--color-learn)] sm:block"
            onChange={(e) => {
              const v = Number(e.target.value);
              setVolume(v);
              setMuted(v === 0);
              mutedRef.current = v === 0;
              try {
                if (engine === "file" && videoRef.current) {
                  videoRef.current.volume = v;
                  videoRef.current.muted = v === 0;
                } else if (engine === "youtube" && apiRef.current?.setVolume) {
                  apiRef.current.setVolume(v * 100);
                  if (v === 0) apiRef.current.mute?.();
                  else apiRef.current.unMute?.();
                } else if (engine === "vimeo" && apiRef.current?.setVolume) {
                  void apiRef.current.setVolume(v);
                }
              } catch {
                /* ignore */
              }
              bumpChrome();
            }}
          />

          <span className="ml-1 text-[12px] font-semibold tabular-nums text-white/90">
            {fmt(time)}
            <span className="text-white/45"> / {fmt(duration)}</span>
          </span>

          <div className="relative ml-auto flex items-center gap-0.5">
            <div className="relative">
              <CtrlBtn
                label="Speed"
                onClick={() => {
                  bumpChrome();
                  setSpeedOpen((v) => !v);
                }}
              >
                <Gauge className="size-[17px]" />
                <span className="ml-0.5 text-[11px] font-bold tabular-nums">{rate}×</span>
              </CtrlBtn>
              {speedOpen && (
                <div className="absolute right-0 bottom-full z-40 mb-2 min-w-[5.5rem] overflow-hidden rounded-xl border border-white/15 bg-black/92 py-1 shadow-lift backdrop-blur-md">
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setPlaybackRate(s)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[12px] font-semibold transition",
                        s === rate
                          ? "bg-[var(--color-learn)]/35 text-white"
                          : "text-white/80 hover:bg-white/10",
                      )}
                    >
                      <span>{s}×</span>
                      {s === 1 && <span className="text-[10px] text-white/50">Normal</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <CtrlBtn label="Fullscreen (F)" onClick={() => void toggleFs()}>
              {fs ? <Minimize2 className="size-[18px]" /> : <Maximize2 className="size-[18px]" />}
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
      className="relative flex h-10 min-w-10 items-center justify-center gap-0.5 rounded-full px-1.5 hover:bg-white/15 active:scale-95"
    >
      {children}
    </button>
  );
}
