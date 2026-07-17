"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
  Gauge,
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { detectVideoProvider, type VideoProvider } from "@/lib/lms";
import { cn } from "@/lib/utils";

type Props = {
  url: string;
  provider?: VideoProvider | null;
  title?: string;
  posterUrl?: string;
  className?: string;
  onEnded?: () => void;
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
 * Unikbiz Learning player — full controls + keyboard shortcuts.
 * Space/K play · ←/→ or J/L seek · F fullscreen · M mute · </> speed
 */
export function NativeMediaPlayer({
  url,
  provider,
  title,
  posterUrl,
  className,
  onEnded,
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

  playingRef.current = playing;
  durationRef.current = duration;
  timeRef.current = time;
  rateRef.current = rate;
  mutedRef.current = muted;

  const showFlash = useCallback((msg: string) => {
    setFlash(msg);
    window.setTimeout(() => setFlash(null), 700);
  }, []);

  const bumpChrome = useCallback(() => {
    setChromeOn(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (playingRef.current && !speedOpen) setChromeOn(false);
    }, 3000);
  }, [speedOpen]);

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

  const togglePlay = useCallback(async () => {
    bumpChrome();
    if (playingRef.current) await pause();
    else await play();
  }, [bumpChrome, pause, play]);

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

    const onMeta = () => {
      setDuration(el.duration || 0);
      durationRef.current = el.duration || 0;
      setReady(true);
      setBuffering(false);
    };
    const onTime = () => {
      setTime(el.currentTime || 0);
      timeRef.current = el.currentTime || 0;
    };
    const onPlay = () => {
      setPlaying(true);
      setBuffering(false);
    };
    const onPause = () => setPlaying(false);
    const onWait = () => setBuffering(true);
    const onCan = () => setBuffering(false);
    const onEnd = () => {
      setPlaying(false);
      setChromeOn(true);
      onEnded?.();
    };
    const onErr = () => {
      setError("This video could not be played");
      setBuffering(false);
    };

    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("durationchange", onMeta);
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
      el.removeEventListener("durationchange", onMeta);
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
  }, [engine, url, onEnded]);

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
          const st = player.getPlayerState();
          setPlaying(st === 1);
          setBuffering(st === 3);
        } catch {
          /* ignore */
        }
      }, 200);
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
          },
          onStateChange: (e: { data: number }) => {
            if (e.data === 0) {
              setPlaying(false);
              setChromeOn(true);
              onEnded?.();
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
  }, [engine, url, uid, onEnded]);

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
        player.on("timeupdate", (data: { seconds: number }) => {
          setTime(data.seconds || 0);
          timeRef.current = data.seconds || 0;
        });
        player.on("play", () => {
          setPlaying(true);
          setBuffering(false);
        });
        player.on("pause", () => setPlaying(false));
        player.on("ended", () => {
          setPlaying(false);
          setChromeOn(true);
          onEnded?.();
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
  }, [engine, url, onEnded]);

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

  return (
    <div
      ref={rootRef}
      tabIndex={0}
      className={cn(
        "ub-player relative isolate overflow-hidden rounded-2xl outline-none",
        "bg-[#0a0a0b] shadow-[0_12px_40px_-12px_rgb(0_0_0/0.45)]",
        "ring-1 ring-black/10",
        "aspect-video w-full touch-manipulation",
        "focus-visible:ring-2 focus-visible:ring-violet-400",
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
          "pointer-events-none absolute inset-0 transition-opacity duration-300",
          "bg-gradient-to-t from-black/90 via-transparent to-black/45",
          chromeOn || !playing ? "opacity-100" : "opacity-0",
        )}
      />

      {/* Click-to-play layer (not covering controls) */}
      <button
        type="button"
        className="absolute inset-0 z-[5] cursor-pointer border-0 bg-transparent"
        style={{ bottom: chromeOn || !playing ? 72 : 0 }}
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
            void togglePlay();
          }}
          className="absolute top-1/2 left-1/2 z-20 flex size-[4.25rem] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#0a0a0b] shadow-[0_8px_30px_rgb(0_0_0/0.35)] transition hover:scale-105 active:scale-95"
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

      {/* Top bar */}
      <div
        className={cn(
          "absolute top-0 inset-x-0 z-20 flex items-start justify-between gap-2 p-3 transition-opacity duration-300",
          chromeOn || !playing ? "opacity-100" : "opacity-0",
        )}
      >
        <span className="rounded-md bg-black/55 px-2 py-1 text-[10px] font-bold tracking-wide text-white/90 uppercase backdrop-blur-sm">
          Unikbiz Player
        </span>
        {title && (
          <span className="max-w-[55%] truncate rounded-md bg-black/45 px-2 py-1 text-[11px] font-semibold text-white/90 backdrop-blur-sm">
            {title}
          </span>
        )}
      </div>

      {/* Controls dock */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 z-30 px-3 pb-3 pt-10 transition-all duration-300",
          chromeOn || !playing
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-4 opacity-0",
        )}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Scrubber */}
        <div
          className="relative mb-3 h-2 cursor-pointer rounded-full bg-white/25"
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
            className="absolute inset-y-0 left-0 rounded-full bg-violet-500"
            style={{ width: `${progress}%` }}
          />
          <div
            className="absolute top-1/2 size-3.5 -translate-y-1/2 rounded-full bg-white shadow-md ring-2 ring-violet-500"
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

          <span className="ml-1 text-[12px] font-semibold tabular-nums text-white/90">
            {fmt(time)}
            <span className="text-white/50"> / {fmt(duration)}</span>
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
                <div className="absolute right-0 bottom-full z-40 mb-2 min-w-[5.5rem] overflow-hidden rounded-xl border border-white/15 bg-black/90 py-1 shadow-lift backdrop-blur-md">
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setPlaybackRate(s)}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-[12px] font-semibold",
                        s === rate ? "bg-violet-500/30 text-white" : "text-white/80 hover:bg-white/10",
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

        <p className="mt-1.5 hidden text-[9px] text-white/40 sm:block">
          Space/K play · J/← −10s · L/→ +10s · F fullscreen · M mute · &lt;&gt; speed
        </p>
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
