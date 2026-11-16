"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Maximize2, Minimize2, Pause, Play, Volume2, VolumeX } from "@/components/ui/icons";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

function fmtClock(sec: number) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Feed video player — Facebook-style inline experience:
 * - muted autoplay while the card is on screen; pauses the moment it scrolls off
 * - click the frame to play / pause; a big center play button shows while paused
 * - hover reveals a control bar: scrub timeline, current time, mute, fullscreen
 * - reports its natural aspect up so the carousel frame matches the source shape
 *
 * Kept deliberately dependency-free (plain <video> + IntersectionObserver) so it
 * works everywhere the web feed renders without extra bundle weight.
 */
export function FeedVideo({
  src,
  poster,
  label,
  active = true,
  onAspect,
  onExpand,
}: {
  src: string;
  poster?: string;
  label?: string;
  /** In a multi-item carousel only the on-screen slide should autoplay. */
  active?: boolean;
  /** Report the video's natural aspect (w/h) once metadata loads. */
  onAspect?: (aspect: number) => void;
  /**
   * Open the full media viewer (post sidebar + comments) — same lightbox images
   * use. When provided, the expand button routes here instead of the browser's
   * native fullscreen, so a video post behaves exactly like an image post.
   */
  onExpand?: () => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  // A manual pause should hold until the card leaves + re-enters the viewport,
  // matching Facebook — otherwise the autoplay effect would instantly resume.
  const pausedByUser = useRef(false);

  // While the fullscreen media viewer is open it owns playback — the inline
  // player must go quiet so a video never plays in two places at once.
  const viewerOpen = useStore((s) => s.viewer.open);

  const [inView, setInView] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffering, setBuffering] = useState(false);
  const [seeking, setSeeking] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [started, setStarted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

  // React's `muted` prop doesn't reliably reflect to the DOM property, and
  // autoplay is only allowed while genuinely muted — so set it imperatively.
  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted;
  }, [muted]);

  // Track viewport visibility — the sole trigger for muted autoplay.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => setInView(entry.isIntersecting && entry.intersectionRatio >= 0.55),
      { threshold: [0, 0.55, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Drive playback from visibility + active slide. Leaving the viewport clears
  // the manual-pause latch so scrolling back autoplays again.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const shouldPlay = inView && active && !viewerOpen;
    if (shouldPlay && !pausedByUser.current) {
      const p = v.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } else {
      v.pause();
      if (!inView) pausedByUser.current = false;
    }
  }, [inView, active, viewerOpen]);

  useEffect(() => {
    function onFs() {
      setFullscreen(document.fullscreenElement === wrapRef.current);
    }
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      pausedByUser.current = false;
      const p = v.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } else {
      pausedByUser.current = true;
      v.pause();
    }
  }, []);

  const toggleMute = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
  }, []);

  const expand = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      // Prefer the app's media viewer (with the post sidebar / comments) so a
      // video opens just like an image; fall back to native fullscreen.
      if (onExpand) {
        onExpand();
        return;
      }
      const el = wrapRef.current;
      if (!el) return;
      if (document.fullscreenElement === el) void document.exitFullscreen?.();
      else void el.requestFullscreen?.();
    },
    [onExpand],
  );

  const seekToClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      const v = videoRef.current;
      if (!el || !v || !duration) return;
      const rect = el.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      v.currentTime = ratio * duration;
      setTime(ratio * duration);
    },
    [duration],
  );

  const progress = duration > 0 ? Math.min(1, Math.max(0, time / duration)) : 0;
  const controlsVisible = hovering || seeking || (!playing && started);

  return (
    <div
      ref={wrapRef}
      className={cn(
        "group/video relative size-full overflow-hidden bg-black",
        fullscreen && "flex items-center justify-center",
      )}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        className={cn("size-full object-contain", fullscreen && "max-h-screen")}
        muted={muted}
        playsInline
        loop
        preload="metadata"
        aria-label={label || "Post video"}
        onClick={togglePlay}
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          if (el.videoWidth > 0 && el.videoHeight > 0) {
            onAspect?.(el.videoWidth / el.videoHeight);
          }
          if (el.duration && Number.isFinite(el.duration)) setDuration(el.duration);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (d && Number.isFinite(d)) setDuration(d);
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onPlay={() => {
          setPlaying(true);
          setStarted(true);
        }}
        onPause={() => setPlaying(false)}
        onWaiting={() => setBuffering(true)}
        onPlaying={() => setBuffering(false)}
        onCanPlay={() => setBuffering(false)}
      />

      {/* Legibility scrim for the bottom control bar (only when controls show). */}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/60 to-transparent transition-opacity duration-200",
          controlsVisible ? "opacity-100" : "opacity-0",
        )}
      />

      {/* Center play — shown while paused. Buffering shows a spinner instead. */}
      {!playing && !buffering && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play video"
          className="absolute inset-0 flex items-center justify-center"
        >
          <span className="flex size-16 items-center justify-center rounded-full bg-black/55 text-white shadow-lg backdrop-blur-sm transition group-hover/video:scale-105 group-hover/video:bg-black/65">
            <Play className="size-8 translate-x-0.5 fill-current" />
          </span>
        </button>
      )}

      {buffering && playing && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Loader2 className="size-9 animate-spin text-white/90" />
        </span>
      )}

      {/* Top-right mute pill — always reachable (matches Facebook autoplay UX). */}
      <button
        type="button"
        onClick={toggleMute}
        aria-label={muted ? "Unmute" : "Mute"}
        className={cn(
          "absolute top-2.5 right-2.5 z-[2] flex size-9 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/70",
          controlsVisible ? "opacity-100" : "opacity-0 group-hover/video:opacity-100",
          muted && "opacity-100",
        )}
      >
        {muted ? <VolumeX className="size-4.5" /> : <Volume2 className="size-4.5" />}
      </button>

      {/* Control bar — scrubber + time + fullscreen. */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 z-[2] flex items-center gap-2.5 px-3 pb-2.5 transition-opacity duration-200",
          controlsVisible ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? "Pause" : "Play"}
          className="shrink-0 text-white/90 transition hover:text-white"
        >
          {playing ? <Pause className="size-4.5 fill-current" /> : <Play className="size-4.5 fill-current" />}
        </button>

        <div
          ref={trackRef}
          role="slider"
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          tabIndex={0}
          className="group/track relative flex h-4 flex-1 cursor-pointer touch-none items-center"
          onPointerDown={(e) => {
            e.preventDefault();
            setSeeking(true);
            seekToClientX(e.clientX);
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (seeking) seekToClientX(e.clientX);
          }}
          onPointerUp={(e) => {
            setSeeking(false);
            e.currentTarget.releasePointerCapture?.(e.pointerId);
          }}
          onKeyDown={(e) => {
            const v = videoRef.current;
            if (!v || !duration) return;
            if (e.key === "ArrowRight") v.currentTime = Math.min(duration, v.currentTime + 5);
            else if (e.key === "ArrowLeft") v.currentTime = Math.max(0, v.currentTime - 5);
          }}
        >
          <span className="absolute inset-x-0 h-1 rounded-full bg-white/30" />
          <span
            className="absolute h-1 rounded-full bg-white"
            style={{ width: `${progress * 100}%` }}
          />
          <span
            className="absolute size-3 -translate-x-1/2 rounded-full bg-white opacity-0 shadow transition-opacity group-hover/track:opacity-100"
            style={{ left: `${progress * 100}%`, opacity: seeking ? 1 : undefined }}
          />
        </div>

        <span className="shrink-0 text-[11px] font-semibold tabular-nums text-white/90">
          {fmtClock(time)} / {fmtClock(duration)}
        </span>

        <button
          type="button"
          onClick={expand}
          aria-label={onExpand ? "Open video" : fullscreen ? "Exit fullscreen" : "Fullscreen"}
          className="shrink-0 text-white/90 transition hover:text-white"
        >
          {!onExpand && fullscreen ? (
            <Minimize2 className="size-4.5" />
          ) : (
            <Maximize2 className="size-4.5" />
          )}
        </button>
      </div>
    </div>
  );
}
