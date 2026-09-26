"use client";

/* ---------------------------------------------------------------------------
   Concurrent-stream limit for the web players (Netflix-style).

   useStreamGate(lessonId) wraps useStreamLease from lib/access-limits.ts:
   - `report(playing)` is fed from the player's onProgress ticks (or the audio
     element). Ticks only arrive while media plays, so "playing" decays to
     false a few seconds after the last playing tick — that is a pause.
   - When the lease is 'blocked' or 'ended' the caller must stop playback; the
     course page and mini player do it by not rendering the player (unmount is
     the one stop that works for every engine: file, YouTube, Vimeo…) and
     rendering <StreamLimitPanel> in its place.
   - After "Stop it and watch here" / "Watch here", `playerKey` changes so the
     player remounts, with `autoplay` true so it starts again by itself.

   Pass lessonId = null for signed-out previews and articles: no lease.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, MonitorSmartphone } from "@/components/ui/icons";
import { useStreamLease, type ActiveStream } from "@/lib/access-limits";
import { toast } from "@/lib/store";
import { btn } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const PAUSE_DECAY_MS = 4000;

export function useStreamGate(lessonId: string | null) {
  const [playing, setPlaying] = useState(false);
  const decay = useRef<number | null>(null);
  const lease = useStreamLease(lessonId, playing);
  const gated = lease.state === "blocked" || lease.state === "ended";
  const [resumes, setResumes] = useState(0);

  const clearDecay = () => {
    if (decay.current) window.clearTimeout(decay.current);
    decay.current = null;
  };

  const report = useCallback((isPlaying: boolean) => {
    clearDecay();
    setPlaying(isPlaying);
    if (isPlaying) decay.current = window.setTimeout(() => setPlaying(false), PAUSE_DECAY_MS);
  }, []);

  useEffect(() => {
    if (gated) {
      clearDecay();
      setPlaying(false);
    }
  }, [gated]);

  useEffect(() => {
    clearDecay();
    setPlaying(false);
    setResumes(0);
  }, [lessonId]);

  useEffect(() => clearDecay, []);

  const { takeOver: leaseTakeOver, retry } = lease;
  const takeOver = useCallback(
    async (leaseId: string) => {
      await leaseTakeOver(leaseId);
      setResumes((n) => n + 1);
    },
    [leaseTakeOver],
  );
  const watchHere = useCallback(() => {
    retry();
    setResumes((n) => n + 1);
  }, [retry]);

  return {
    state: lease.state,
    active: lease.active,
    gated,
    report,
    /** Changes after a take-over so the player remounts and resumes. */
    playerKey: resumes,
    /** True once the member chose to resume here — start without a click. */
    autoplay: resumes > 0,
    takeOver,
    watchHere,
  };
}

export type StreamGate = ReturnType<typeof useStreamGate>;

function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.round(m / 60)} h ago`;
}

/** Fills the video area (dark in both themes). Renders nothing unless gated. */
export function StreamLimitPanel({ gate, compact = false }: { gate: StreamGate; compact?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  if (!gate.gated) return null;

  const stop = async (a: ActiveStream) => {
    setBusy(a.lease_id);
    try {
      await gate.takeOver(a.lease_id);
    } catch {
      toast("Could not stop that stream. Try again.", "danger");
    } finally {
      setBusy(null);
    }
  };

  if (gate.state === "ended") {
    return (
      <div className="flex h-full min-h-[180px] w-full flex-col items-center justify-center gap-2 bg-black p-5 text-center text-white">
        <MonitorSmartphone className="size-6 text-white/80" />
        <p className={cn("font-bold", compact ? "text-[13px]" : "text-sm")}>Playback stopped</p>
        <p className="max-w-sm text-[12px] text-white/70">
          This account started watching on another device.
        </p>
        <button type="button" className={cn(btn("primary", "sm"), "mt-1")} onClick={gate.watchHere}>
          Watch here
        </button>
      </div>
    );
  }

  const n = gate.active.length;
  return (
    <div className="flex h-full min-h-[180px] w-full flex-col items-center justify-center gap-2 overflow-y-auto bg-black p-4 text-center text-white">
      <p className={cn("font-bold", compact ? "text-[13px]" : "text-sm")}>
        Watching on {n} other device{n === 1 ? "" : "s"} — your limit is {n}
      </p>
      {!compact && (
        <p className="text-[12px] text-white/70">Stop one of them to watch here.</p>
      )}
      <ul className="mt-1 w-full max-w-md space-y-1.5">
        {gate.active.map((a) => (
          <li
            key={a.lease_id}
            className="flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2 text-left"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-[12px] font-bold">{a.device_name || "Another device"}</p>
              <p className="truncate text-[11px] text-white/60">Playing · active {ago(a.heartbeat_at)}</p>
            </div>
            <button
              type="button"
              disabled={!!busy}
              className={cn(btn("primary", "sm"), "shrink-0")}
              onClick={() => void stop(a)}
            >
              {busy === a.lease_id ? <Loader2 className="size-3.5 animate-spin" /> : null}
              {compact ? "Watch here" : "Stop it and watch here"}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
