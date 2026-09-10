"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Pause, Play } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

type Props = {
  src: string;
  durationSec?: number;
  /** Outgoing bubble uses light-on-brand treatment. */
  mine?: boolean;
  className?: string;
};

/** Deterministic pseudo-waveform from URL — same bars every render. */
function barsFromSrc(src: string, count: number): number[] {
  let h = 0;
  for (let i = 0; i < src.length; i++) h = (h * 31 + src.charCodeAt(i)) >>> 0;
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    h = (h * 1664525 + 1013904223) >>> 0;
    const t = i / (count - 1);
    const envelope = 0.52 + 0.48 * Math.sin(t * Math.PI);
    const noise = 0.32 + ((h % 100) / 100) * 0.68;
    out.push(Math.min(1, Math.max(0.22, envelope * noise)));
  }
  return out;
}

function formatSec(sec: number, mode: "floor" | "round" = "floor") {
  const raw = Math.max(0, sec || 0);
  const s = mode === "round" ? Math.round(raw) : Math.floor(raw);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Exclusive playback — only one voice note plays at a time. */
let pauseActiveWebVoice: (() => void) | null = null;

function mediaDuration(el: HTMLAudioElement): number {
  const d = el.duration;
  return Number.isFinite(d) && d > 0 && d !== Infinity ? d : 0;
}

/**
 * Custom voice-note chrome — replaces native <audio controls>.
 * Progress + timer are driven from the same rAF clock as the element.
 */
export function VoiceNotePlayer({ src, durationSec, mine, className }: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef(0);
  const metaDur = durationSec && durationSec > 0 ? durationSec : 0;

  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(metaDur);
  const labelId = useId();
  const bars = useMemo(() => barsFromSrc(src, 32), [src]);
  const pauseImpl = useRef(() => {
    audioRef.current?.pause();
  });
  pauseImpl.current = () => {
    audioRef.current?.pause();
  };
  /** Stable identity for exclusive-playback registry. */
  const stablePause = useRef(() => {
    pauseImpl.current();
  });

  useEffect(() => {
    setCurrentTime(0);
    setPlaying(false);
    setDuration(metaDur);
  }, [src, metaDur]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const stopRaf = () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };

    const resolvedDur = () => {
      const md = mediaDuration(el);
      // Prefer real media duration; meta is only a cold-start fallback.
      return md > 0 ? md : metaDur;
    };

    const sync = () => {
      const t = el.currentTime || 0;
      const d = resolvedDur();
      setCurrentTime(t);
      if (d > 0) setDuration(d);
    };

    const tick = () => {
      sync();
      if (!el.paused && !el.ended) {
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    const onPlay = () => {
      setPlaying(true);
      stopRaf();
      rafRef.current = requestAnimationFrame(tick);
    };
    const onPause = () => {
      setPlaying(false);
      stopRaf();
      sync();
      if (pauseActiveWebVoice === stablePause.current) {
        pauseActiveWebVoice = null;
      }
    };
    const onEnded = () => {
      setPlaying(false);
      stopRaf();
      const learned = mediaDuration(el) || el.currentTime || metaDur;
      if (learned > 0) setDuration(learned);
      setCurrentTime(0);
      if (pauseActiveWebVoice === stablePause.current) {
        pauseActiveWebVoice = null;
      }
      try {
        el.currentTime = 0;
      } catch {
        /* ignore */
      }
    };
    const onMeta = () => {
      const d = resolvedDur();
      if (d > 0) setDuration(d);
    };

    el.addEventListener("play", onPlay);
    el.addEventListener("playing", onPlay);
    el.addEventListener("pause", onPause);
    el.addEventListener("ended", onEnded);
    el.addEventListener("loadedmetadata", onMeta);
    el.addEventListener("durationchange", onMeta);
    el.addEventListener("timeupdate", sync);
    el.addEventListener("seeked", sync);

    if (el.readyState >= 1) onMeta();
    sync();

    return () => {
      stopRaf();
      if (pauseActiveWebVoice === stablePause.current) {
        pauseActiveWebVoice = null;
      }
      el.pause();
      el.removeEventListener("play", onPlay);
      el.removeEventListener("playing", onPlay);
      el.removeEventListener("pause", onPause);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("loadedmetadata", onMeta);
      el.removeEventListener("durationchange", onMeta);
      el.removeEventListener("timeupdate", sync);
      el.removeEventListener("seeked", sync);
    };
  }, [src, metaDur]);

  async function toggle() {
    const el = audioRef.current;
    if (!el) return;
    if (!el.paused) {
      el.pause();
      return;
    }
    try {
      if (pauseActiveWebVoice && pauseActiveWebVoice !== stablePause.current) {
        pauseActiveWebVoice();
      }
      pauseActiveWebVoice = stablePause.current;

      const d = mediaDuration(el) || duration || metaDur;
      if (el.ended || (d > 0 && el.currentTime >= d - 0.04)) {
        el.currentTime = 0;
        setCurrentTime(0);
      }
      await el.play();
    } catch {
      setPlaying(false);
      if (pauseActiveWebVoice === stablePause.current) {
        pauseActiveWebVoice = null;
      }
    }
  }

  function seek(ratio: number) {
    const el = audioRef.current;
    if (!el) return;
    const d = mediaDuration(el) || duration || metaDur;
    if (d <= 0) return;
    const next = Math.min(d, Math.max(0, ratio * d));
    el.currentTime = next;
    setCurrentTime(next);
    setDuration(d);
  }

  // Progress locked to the same duration the timer uses.
  const total = duration > 0 ? duration : metaDur;
  const active = playing || currentTime > 0.04;
  const progress =
    total > 0 && !(!playing && currentTime < 0.04)
      ? Math.min(1, Math.max(0, currentTime / total))
      : 0;
  // Idle: total length (rounded). Active: elapsed.
  const displayTime =
    total <= 0
      ? "0:00"
      : active
        ? formatSec(currentTime, "floor")
        : formatSec(total, "round");

  return (
    <div
      className={cn(
        "flex min-w-[12.5rem] max-w-[17.5rem] items-center gap-3",
        className,
      )}
      role="group"
      aria-labelledby={labelId}
    >
      <audio
        ref={audioRef}
        src={src}
        preload="auto"
        className="hidden"
      />

      <button
        type="button"
        onClick={() => void toggle()}
        aria-label={playing ? "Pause voice note" : "Play voice note"}
        style={
          playing
            ? ({
                "--ub-voice-ring": mine
                  ? "rgba(255,255,255,0.5)"
                  : "rgba(99,102,241,0.5)",
              } as React.CSSProperties)
            : undefined
        }
        className={cn(
          "relative flex size-10 shrink-0 items-center justify-center rounded-full transition active:scale-[0.96]",
          mine
            ? "bg-white/22 text-white hover:bg-white/30"
            : "bg-brand text-white shadow-[0_2px_10px_rgba(20,64,110,0.28)] hover:brightness-110",
          playing && "ub-voice-btn-playing",
        )}
      >
        {/* Keyed so the icon re-mounts and pops on each play/pause flip. */}
        <span key={playing ? "pause" : "play"} className="ub-voice-ic flex">
          {playing ? (
            <Pause className="size-3.5 fill-current" strokeWidth={0} />
          ) : (
            <Play className="size-3.5 translate-x-px fill-current" strokeWidth={0} />
          )}
        </span>
      </button>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          id={labelId}
          aria-label="Seek voice note"
          className="relative flex h-8 w-full items-end gap-[1.5px]"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - rect.left) / rect.width;
            seek(ratio);
          }}
        >
          {bars.map((h, i) => {
            const filled = (i + 0.5) / bars.length <= progress;
            const atHead =
              playing &&
              Math.abs((i + 0.5) / bars.length - progress) <= 0.55 / bars.length;
            return (
              <span
                key={i}
                className={cn(
                  "min-h-[3px] w-full rounded-full transition-colors duration-75",
                  mine
                    ? filled
                      ? "bg-white"
                      : "bg-white/28"
                    : filled
                      ? "bg-brand"
                      : "bg-ink/15 dark:bg-white/18",
                  // Playhead beats hardest; every other bar rides the equalizer
                  // ripple while the note plays, staggered so the wave travels.
                  atHead ? "ub-voice-head" : playing && "ub-voice-eq",
                )}
                style={{
                  height: `${Math.round(h * 100)}%`,
                  animationDelay:
                    playing && !atHead ? `${((i % 12) * 0.06).toFixed(2)}s` : undefined,
                }}
              />
            );
          })}
        </button>
        <div
          className={cn(
            "mt-1 flex items-center justify-between gap-2 text-[11px] font-semibold tabular-nums tracking-wide",
            mine ? "text-white/72" : "text-ink-3",
          )}
        >
          <span>{displayTime}</span>
          {!active ? (
            <span className={cn("text-[10px] font-medium", mine ? "text-white/45" : "text-ink-3/80")}>
              Voice
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Animated bars used while recording in the composer. */
export function RecordingWave({ className }: { className?: string }) {
  return (
    <div
      className={cn("flex h-5 items-end gap-[3px]", className)}
      aria-hidden
    >
      {Array.from({ length: 16 }).map((_, i) => (
        <span
          key={i}
          className="w-[3px] rounded-full bg-danger/80"
          style={{
            height: "40%",
            animation: `ub-voice-bar 0.9s ease-in-out ${i * 0.05}s infinite alternate`,
          }}
        />
      ))}
    </div>
  );
}
