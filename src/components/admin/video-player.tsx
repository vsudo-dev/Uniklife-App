"use client";

import { useEffect, useRef, useState } from "react";
import {
  Captions,
  Check,
  KeyRound,
  Loader2,
  Lock,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture,
  Play,
  RotateCcw,
  RotateCw,
  Settings,
  ShieldCheck,
  Volume2,
  VolumeX,
} from "@/components/ui/icons";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

const WM = "venu@unikventures.in";
const SPEEDS = [0.5, 1, 1.25, 1.5, 2];
const QUALITIES = ["Auto", "1080p", "720p", "480p"];
const CAPTIONS = ["Off", "English", "తెలుగు"];

function parseDur(d: string): number {
  const [m, s] = d.split(":").map(Number);
  return (m || 0) * 60 + (s || 0);
}
function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/* A premium, JW/Netflix-style player. No real media — playback is simulated so
   the full player chrome (scrubber, controls, settings, fullscreen) is live. */
export function VideoPlayer({
  title,
  duration,
  levelName,
  secured,
  enterprise,
  watermark,
}: {
  title: string;
  duration: string;
  levelName: string;
  secured: boolean;
  enterprise: boolean;
  watermark: boolean;
}) {
  const total = parseDur(duration);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0); // 0..1
  const [buffering, setBuffering] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const [speed, setSpeed] = useState(1);
  const [quality, setQuality] = useState("Auto");
  const [caption, setCaption] = useState("Off");
  const [menu, setMenu] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [fs, setFs] = useState(false);

  const boxRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const seekingRef = useRef(false);
  const hideRef = useRef<number | undefined>(undefined);

  // Simulated playback tick.
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      setProgress((p) => {
        const next = p + (0.25 * speed) / total;
        if (next >= 1) return 1;
        return next;
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [playing, speed, total]);

  useEffect(() => {
    if (progress >= 1 && playing) setPlaying(false);
  }, [progress, playing]);

  // Auto-hide controls while playing.
  useEffect(() => {
    if (!playing) setShowControls(true);
  }, [playing]);

  useEffect(() => {
    const onFs = () => setFs(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  function poke() {
    setShowControls(true);
    window.clearTimeout(hideRef.current);
    if (playing && !menu) hideRef.current = window.setTimeout(() => setShowControls(false), 2600);
  }

  function play() {
    if (progress >= 1) setProgress(0);
    setBuffering(true);
    window.setTimeout(() => {
      setBuffering(false);
      setPlaying(true);
    }, 550);
  }
  function togglePlay() {
    if (playing) setPlaying(false);
    else play();
  }
  function skip(sec: number) {
    setProgress((p) => Math.min(1, Math.max(0, p + sec / total)));
  }

  function seekAt(clientX: number) {
    const r = trackRef.current?.getBoundingClientRect();
    if (!r) return;
    setProgress(Math.min(1, Math.max(0, (clientX - r.left) / r.width)));
  }

  async function toggleFs() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await boxRef.current?.requestFullscreen();
    } catch {
      toast("Fullscreen blocked by the browser", "info");
    }
  }

  const current = progress * total;
  const wmCorner = ["top-11 left-3", "top-11 right-3", "bottom-16 right-3", "bottom-16 left-3"][Math.floor(progress * 16) % 4];

  return (
    <div
      ref={boxRef}
      onMouseMove={poke}
      onMouseLeave={() => playing && !menu && setShowControls(false)}
      className={cn("group relative aspect-video w-full select-none overflow-hidden rounded-2xl border border-line bg-black", fs && "rounded-none")}
    >
      {/* video surface */}
      <div className={cn("absolute inset-0 bg-gradient-to-br from-[#101826] via-[#0b0f17] to-black", playing && "animate-pulse")} style={playing ? { animationDuration: "3s" } : undefined} />
      <div className="absolute inset-0 grid place-items-center text-white/10">
        <ShieldCheck className="size-24" />
      </div>

      {/* buffering */}
      {buffering && (
        <div className="absolute inset-0 grid place-items-center bg-black/40">
          <span className="flex flex-col items-center gap-2 text-white/80">
            <Loader2 className="size-8 animate-spin" />
            <span className="text-[11px] font-semibold">Requesting signed token…</span>
          </span>
        </div>
      )}

      {/* center play/pause */}
      {!buffering && showControls && (
        <button onClick={togglePlay} aria-label={playing ? "Pause" : "Play"} className="absolute inset-0 z-10 grid place-items-center">
          <span className="flex size-16 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-md transition hover:scale-105 hover:bg-white/25">
            {playing ? <Pause className="size-7 fill-current" /> : <Play className="size-7 translate-x-0.5 fill-current" />}
          </span>
        </button>
      )}

      {/* dynamic anti-piracy watermark */}
      {watermark && (
        <div className="pointer-events-none absolute inset-0 z-20 select-none">
          <span className={cn("absolute rounded bg-black/25 px-1.5 py-0.5 font-mono text-[9px] text-white/70 backdrop-blur-sm transition-all duration-700", wmCorner)}>
            {WM} · sess_8f2a1c
          </span>
          <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 -rotate-12 font-mono text-[11px] text-white/[0.06]">{WM}</span>
        </div>
      )}

      {/* top gradient: title + security */}
      <div className={cn("absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 bg-gradient-to-b from-black/70 to-transparent p-3 transition-opacity", showControls ? "opacity-100" : "opacity-0")}>
        <p className="truncate text-[13px] font-bold text-white">{title}</p>
        <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
          <Chip icon={Lock}>{levelName}</Chip>
          {secured && <Chip icon={KeyRound}>Token 5m</Chip>}
          {enterprise && <Chip icon={ShieldCheck}>Encrypted</Chip>}
        </div>
      </div>

      {/* settings popover */}
      {menu && (
        <div className="absolute right-3 bottom-14 z-30 w-52 rounded-xl border border-white/10 bg-black/80 p-2 text-white shadow-lift backdrop-blur-md">
          <MenuGroup label="Speed">
            {SPEEDS.map((s) => <MenuItem key={s} active={speed === s} onClick={() => setSpeed(s)}>{s}×</MenuItem>)}
          </MenuGroup>
          <MenuGroup label="Quality">
            {QUALITIES.map((q) => <MenuItem key={q} active={quality === q} onClick={() => setQuality(q)}>{q}</MenuItem>)}
          </MenuGroup>
          <MenuGroup label="Captions">
            {CAPTIONS.map((c) => <MenuItem key={c} active={caption === c} onClick={() => setCaption(c)}>{c}</MenuItem>)}
          </MenuGroup>
        </div>
      )}

      {/* bottom controls */}
      <div className={cn("absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-3 pt-8 pb-2.5 transition-opacity", showControls ? "opacity-100" : "opacity-0")}>
        {/* scrubber */}
        <div
          ref={trackRef}
          onPointerDown={(e) => { seekingRef.current = true; e.currentTarget.setPointerCapture(e.pointerId); seekAt(e.clientX); }}
          onPointerMove={(e) => { if (seekingRef.current) seekAt(e.clientX); }}
          onPointerUp={(e) => { seekingRef.current = false; e.currentTarget.releasePointerCapture(e.pointerId); }}
          className="group/track relative flex h-4 cursor-pointer items-center"
        >
          <span className="h-1 w-full overflow-hidden rounded-full bg-white/25 transition-all group-hover/track:h-1.5">
            <span className="block h-full bg-white/40" style={{ width: `${Math.min(100, progress * 100 + 12)}%` }} />
          </span>
          <span className="absolute h-1 rounded-full bg-brand transition-all group-hover/track:h-1.5" style={{ width: `${progress * 100}%` }} />
          <span className="absolute size-3 -translate-x-1/2 rounded-full bg-brand opacity-0 shadow transition-opacity group-hover/track:opacity-100" style={{ left: `${progress * 100}%` }} />
        </div>

        {/* buttons */}
        <div className="mt-1.5 flex items-center gap-1 text-white">
          <Ctrl onClick={togglePlay} label={playing ? "Pause" : "Play"}>{playing ? <Pause className="size-4.5 fill-current" /> : <Play className="size-4.5 fill-current" />}</Ctrl>
          <Ctrl onClick={() => skip(-10)} label="Back 10s"><RotateCcw className="size-4.5" /></Ctrl>
          <Ctrl onClick={() => skip(10)} label="Forward 10s"><RotateCw className="size-4.5" /></Ctrl>
          <div className="group/vol flex items-center">
            <Ctrl onClick={() => setMuted((m) => !m)} label="Mute">{muted || volume === 0 ? <VolumeX className="size-4.5" /> : <Volume2 className="size-4.5" />}</Ctrl>
            <input
              type="range" min={0} max={1} step={0.05} value={muted ? 0 : volume}
              onChange={(e) => { setVolume(Number(e.target.value)); setMuted(false); }}
              className="h-1 w-0 cursor-pointer opacity-0 accent-brand transition-all group-hover/vol:w-16 group-hover/vol:opacity-100"
            />
          </div>
          <span className="ml-1 font-mono text-[11px] text-white/85">{fmt(current)} / {duration}</span>

          <span className="flex-1" />

          {caption !== "Off" && <span className="rounded bg-white/15 px-1 text-[9px] font-bold">CC</span>}
          <Ctrl onClick={() => setCaption((c) => (c === "Off" ? "English" : "Off"))} label="Captions"><Captions className={cn("size-4.5", caption !== "Off" && "text-brand")} /></Ctrl>
          <Ctrl onClick={() => { setMenu((m) => !m); setShowControls(true); }} label="Settings"><Settings className={cn("size-4.5 transition-transform", menu && "rotate-45")} /></Ctrl>
          <Ctrl onClick={() => toast("Picture-in-picture", "info")} label="Picture-in-picture"><PictureInPicture className="size-4.5" /></Ctrl>
          <Ctrl onClick={toggleFs} label="Fullscreen">{fs ? <Minimize className="size-4.5" /> : <Maximize className="size-4.5" />}</Ctrl>
        </div>
      </div>
    </div>
  );
}

function Chip({ icon: Icon, children }: { icon: typeof Lock; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-black/40 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-sm">
      <Icon className="size-3" /> {children}
    </span>
  );
}

function Ctrl({ onClick, label, children }: { onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} title={label} className="flex size-8 items-center justify-center rounded-lg text-white/90 transition hover:bg-white/15 hover:text-white">
      {children}
    </button>
  );
}

function MenuGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-1 last:mb-0">
      <p className="px-2 pb-0.5 text-[9px] font-bold tracking-wide text-white/50 uppercase">{label}</p>
      <div className="flex flex-wrap gap-1 px-1">{children}</div>
    </div>
  );
}

function MenuItem({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={cn("flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition", active ? "bg-brand text-white" : "text-white/80 hover:bg-white/10")}>
      {active && <Check className="size-3" />} {children}
    </button>
  );
}
