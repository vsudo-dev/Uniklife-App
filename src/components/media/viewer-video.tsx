"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Volume1,
  Volume2,
  VolumeX,
} from "@/components/ui/icons";
import { cn } from "@/lib/utils";

function fmtClock(sec: number) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const h = Math.floor(m / 60);
  const mm = h > 0 ? String(m % 60).padStart(2, "0") : `${m % 60}`;
  return h > 0 ? `${h}:${mm}:${String(s % 60).padStart(2, "0")}` : `${mm}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Fullscreen viewer video — Facebook "theater" style custom controls (replaces
 * the browser's native <video controls>):
 * - autoplays with sound on open (falls back to muted if the browser blocks it)
 * - big center play/pause, click the frame to toggle, double-click for fullscreen
 * - hover control bar: scrub timeline with a buffered track, play/pause, volume
 *   slider, elapsed / total time, and a fullscreen toggle
 * - controls auto-hide after a couple of idle seconds while playing
 */
export function ViewerVideo({
  src,
  poster,
  label,
}: {
  src: string;
  poster?: string;
  label?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [buffering, setBuffering] = useState(false);
  const [seeking, setSeeking] = useState(false);
  const [controlsShown, setControlsShown] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);

  // Try to play with sound (opening the viewer is a user gesture, so most
  // browsers allow it). If it's still blocked, retry muted so it never stalls.
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const p = v.play();
    if (p && typeof p.catch === "function") {
      p.catch(() => {
        v.muted = true;
        setMuted(true);
        v.play().catch(() => {});
      });
    }
  }, [src]);

  useEffect(() => {
    function onFs() {
      setFullscreen(document.fullscreenElement === wrapRef.current);
    }
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // Auto-hide controls after idle while playing; always show while paused.
  const nudgeControls = useCallback(() => {
    setControlsShown(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) setControlsShown(false);
    }, 2600);
  }, []);

  useEffect(() => {
    nudgeControls();
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, [nudgeControls]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      const p = v.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
    } else {
      v.pause();
    }
    nudgeControls();
  }, [nudgeControls]);

  const cycleMute = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      const v = videoRef.current;
      if (!v) return;
      // Unmuting a zero-volume track should restore audible sound.
      if (v.muted || v.volume === 0) {
        v.muted = false;
        if (v.volume === 0) {
          v.volume = 1;
          setVolume(1);
        }
        setMuted(false);
      } else {
        v.muted = true;
        setMuted(true);
      }
    },
    [],
  );

  const setVol = useCallback((next: number) => {
    const v = videoRef.current;
    if (!v) return;
    const clamped = Math.min(1, Math.max(0, next));
    v.volume = clamped;
    v.muted = clamped === 0;
    setVolume(clamped);
    setMuted(clamped === 0);
  }, []);

  const toggleFullscreen = useCallback((e?: React.MouseEvent) => {
    e?.stopPropagation();
    const el = wrapRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) void document.exitFullscreen?.();
    else void el.requestFullscreen?.();
  }, []);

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
  const bufferedPct = duration > 0 ? Math.min(1, buffered / duration) : 0;
  const controlsVisible = controlsShown || !playing || seeking;
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  return (
    <div
      ref={wrapRef}
      className="group/viewer relative flex max-h-full max-w-full items-center justify-center"
      onMouseMove={nudgeControls}
      onMouseLeave={() => {
        if (videoRef.current && !videoRef.current.paused) setControlsShown(false);
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        className="max-h-full max-w-full object-contain outline-none"
        playsInline
        autoPlay
        aria-label={label || "Post video"}
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (d && Number.isFinite(d)) setDuration(d);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (d && Number.isFinite(d)) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setTime(v.currentTime);
          if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1));
        }}
        onProgress={(e) => {
          const v = e.currentTarget;
          if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1));
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          setControlsShown(true);
        }}
        onVolumeChange={(e) => {
          setMuted(e.currentTarget.muted);
          setVolume(e.currentTarget.volume);
        }}
        onWaiting={() => setBuffering(true)}
        onPlaying={() => setBuffering(false)}
        onCanPlay={() => setBuffering(false)}
        onEnded={() => setControlsShown(true)}
      />

      {/* Center play — while paused (not while buffering). */}
      {!playing && !buffering && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play video"
          className="absolute inset-0 flex items-center justify-center"
        >
          <span className="flex size-20 items-center justify-center rounded-full bg-black/55 text-white shadow-xl backdrop-blur-sm transition hover:scale-105 hover:bg-black/70">
            <Play className="size-10 translate-x-1 fill-current" />
          </span>
        </button>
      )}

      {buffering && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <Loader2 className="size-12 animate-spin text-white/90" />
        </span>
      )}

      {/* Bottom control bar — Facebook theater style. */}
      <div
        className={cn(
          "absolute inset-x-0 bottom-0 z-[1] bg-gradient-to-t from-black/75 via-black/25 to-transparent px-3 pb-2.5 pt-10 transition-opacity duration-200 sm:px-4",
          controlsVisible ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Scrub timeline with buffered track. */}
        <div
          ref={trackRef}
          role="slider"
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          tabIndex={0}
          className="group/track relative flex h-4 cursor-pointer touch-none items-center"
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
          <span className="absolute inset-x-0 h-1 rounded-full bg-white/25 transition-all group-hover/track:h-1.5" />
          <span
            className="absolute h-1 rounded-full bg-white/40 transition-all group-hover/track:h-1.5"
            style={{ width: `${bufferedPct * 100}%` }}
          />
          <span
            className="absolute h-1 rounded-full bg-brand transition-all group-hover/track:h-1.5"
            style={{ width: `${progress * 100}%` }}
          />
          <span
            className="absolute size-3.5 -translate-x-1/2 rounded-full bg-white shadow transition-transform"
            style={{ left: `${progress * 100}%`, transform: `translateX(-50%) scale(${seeking ? 1 : 0})` }}
          />
        </div>

        {/* Button row. */}
        <div className="mt-1 flex items-center gap-3 text-white">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? "Pause" : "Play"}
            className="shrink-0 text-white/95 transition hover:text-white"
          >
            {playing ? <Pause className="size-5 fill-current" /> : <Play className="size-5 fill-current" />}
          </button>

          {/* Volume — button + slider that expands on hover. */}
          <div className="group/vol flex items-center gap-1.5">
            <button
              type="button"
              onClick={cycleMute}
              aria-label={muted ? "Unmute" : "Mute"}
              className="shrink-0 text-white/95 transition hover:text-white"
            >
              <VolumeIcon className="size-5" />
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label="Volume"
              onChange={(e) => setVol(Number(e.target.value))}
              className="viewer-volume h-1 w-0 cursor-pointer opacity-0 transition-all duration-200 group-hover/vol:w-20 group-hover/vol:opacity-100 focus-visible:w-20 focus-visible:opacity-100"
              style={{
                background: `linear-gradient(to right, #fff ${(muted ? 0 : volume) * 100}%, rgba(255,255,255,0.3) ${(muted ? 0 : volume) * 100}%)`,
              }}
            />
          </div>

          <span className="shrink-0 text-[12px] font-semibold tabular-nums text-white/90">
            {fmtClock(time)} <span className="text-white/50">/</span> {fmtClock(duration)}
          </span>

          <div className="flex-1" />

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}
            className="shrink-0 text-white/95 transition hover:text-white"
          >
            {fullscreen ? <Minimize2 className="size-5" /> : <Maximize2 className="size-5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
