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
    // Height 28%–100% with a soft mid emphasis (voice envelope)
    const t = i / (count - 1);
    const envelope = 0.55 + 0.45 * Math.sin(t * Math.PI);
    const noise = 0.35 + (h % 100) / 100 * 0.65;
    out.push(Math.min(1, Math.max(0.28, envelope * noise)));
  }
  return out;
}

function formatSec(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Custom voice-note chrome — replaces native <audio controls>, which fight
 * bubble colors and look like form chrome inside a chat.
 *
 * Layout:  [▶]  ━▁▃▅▂▁▃▇▅▃▁  0:12
 */
export function VoiceNotePlayer({ src, durationSec, mine, className }: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(durationSec ?? 0);
  const labelId = useId();

  const bars = useMemo(() => barsFromSrc(src, 28), [src]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;

    const onTime = () => {
      const d = el.duration;
      if (Number.isFinite(d) && d > 0) {
        setDuration(d);
        setProgress(el.currentTime / d);
      } else if (durationSec && durationSec > 0) {
        setProgress(el.currentTime / durationSec);
      }
    };
    const onEnded = () => {
      setPlaying(false);
      setProgress(0);
      el.currentTime = 0;
    };
    const onMeta = () => {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        setDuration(el.duration);
      }
    };

    el.addEventListener("timeupdate", onTime);
    el.addEventListener("ended", onEnded);
    el.addEventListener("loadedmetadata", onMeta);
    return () => {
      el.removeEventListener("timeupdate", onTime);
      el.removeEventListener("ended", onEnded);
      el.removeEventListener("loadedmetadata", onMeta);
    };
  }, [src, durationSec]);

  async function toggle() {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
      setPlaying(false);
      return;
    }
    try {
      await el.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  }

  function seek(ratio: number) {
    const el = audioRef.current;
    if (!el) return;
    const d =
      Number.isFinite(el.duration) && el.duration > 0
        ? el.duration
        : durationSec || 0;
    if (d <= 0) return;
    el.currentTime = Math.min(d, Math.max(0, ratio * d));
    setProgress(el.currentTime / d);
  }

  const displayDur = duration || durationSec || 0;
  const displayTime = playing || progress > 0
    ? formatSec(displayDur * progress)
    : formatSec(displayDur);

  return (
    <div
      className={cn(
        "flex min-w-[11.5rem] max-w-[16.5rem] items-center gap-2.5",
        className,
      )}
      role="group"
      aria-labelledby={labelId}
    >
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />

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
          className="flex h-7 w-full items-end gap-[2px]"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = (e.clientX - rect.left) / rect.width;
            seek(ratio);
          }}
        >
          {bars.map((h, i) => {
            const filled = i / bars.length <= progress;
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
