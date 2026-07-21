"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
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
    const envelope = 0.55 + 0.45 * Math.sin(t * Math.PI);
    const noise = 0.35 + ((h % 100) / 100) * 0.65;
    out.push(Math.min(1, Math.max(0.28, envelope * noise)));
  }
  return out;
}

function formatSec(sec: number) {
  const s = Math.max(0, Math.floor(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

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
  const bars = useMemo(() => barsFromSrc(src, 28), [src]);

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
    };
    const onEnded = () => {
      setPlaying(false);
      stopRaf();
      const learned = mediaDuration(el) || el.currentTime || metaDur;
      if (learned > 0) setDuration(learned);
      setCurrentTime(0);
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
      const d = mediaDuration(el) || duration || metaDur;
      if (el.ended || (d > 0 && el.currentTime >= d - 0.04)) {
        el.currentTime = 0;
        setCurrentTime(0);
      }
      await el.play();
    } catch {
      setPlaying(false);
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
  // Idle: total length. Active: elapsed — both from the same clock.
  const displayTime = active ? formatSec(currentTime) : formatSec(total);

  return (
    <div
      className={cn(
        "flex min-w-[11.5rem] max-w-[16.5rem] items-center gap-2.5",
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
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full transition active:scale-[0.96]",
          mine
            ? "bg-white/20 text-white hover:bg-white/28"
            : "bg-brand text-white hover:brightness-110",
        )}
      >
        {playing ? (
          <Pause className="size-3.5 fill-current" strokeWidth={0} />
        ) : (
          <Play className="size-3.5 translate-x-px fill-current" strokeWidth={0} />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          id={labelId}
          aria-label="Seek voice note"
          className="relative flex h-7 w-full items-end gap-[2px]"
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
              Math.abs((i + 0.5) / bars.length - progress) <= 0.5 / bars.length;
            return (
              <span
                key={i}
                className={cn(
                  "min-h-[3px] w-full rounded-full transition-colors duration-75",
                  mine
                    ? filled
                      ? "bg-white"
                      : "bg-white/30"
                    : filled
                      ? "bg-brand"
                      : "bg-ink/15 dark:bg-white/18",
                  atHead && "ub-voice-head",
                )}
                style={{ height: `${Math.round(h * 100)}%` }}
              />
            );
          })}
        </button>
        <p
          className={cn(
            "mt-0.5 text-[10px] font-semibold tabular-nums tracking-wide",
            mine ? "text-white/70" : "text-ink-3",
          )}
        >
          {displayTime}
        </p>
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
