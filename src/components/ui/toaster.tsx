"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Info, Sparkles, X } from "@/components/ui/icons";
import { bindToastAudioUnlock } from "@/lib/toast-sound";
import { dismissToast, useStore, type Toast } from "@/lib/store";
import { cn } from "@/lib/utils";

/** Visible lifetime before exit choreography begins */
const HOLD_MS = 3600;
/* A failure is not a confirmation. Success can vanish in 3.6s because nothing
   is asked of the reader; an error is the one trace of something that needs
   acting on (often the only trace — see the z-index note below), so it holds
   roughly twice as long before leaving. */
const DANGER_HOLD_MS = 7000;
const EXIT_MS = 380;

type Phase = "enter" | "shown" | "leave";

const TONE: Record<
  Toast["tone"],
  {
    icon: typeof Info;
    glow: string;
    ink: string;
    mark: string;
  }
> = {
  success: {
    icon: Check,
    glow: "rgba(16,185,129,0.48)",
    ink: "text-success",
    mark: "bg-success",
  },
  info: {
    icon: Info,
    glow: "rgba(29,78,216,0.4)",
    ink: "text-brand",
    mark: "bg-brand",
  },
  ai: {
    icon: Sparkles,
    glow: "rgba(124,58,237,0.45)",
    ink: "text-ai",
    mark: "bg-ai",
  },
  danger: {
    icon: AlertCircle,
    glow: "rgba(239,68,68,0.45)",
    ink: "text-danger",
    mark: "bg-danger",
  },
};

/**
 * Status Island — top-center floating system toast.
 * Senior Framer/Figma craft: spring overshoot, ambient bloom, staggered
 * glyph + copy, glass capsule. Not a generic snackbar.
 */
export function Toaster() {
  const toasts = useStore((s) => s.toasts);

  useEffect(() => {
    bindToastAudioUnlock();
  }, []);

  if (toasts.length === 0) return null;

  /* Newest last in store — reverse so newest faces the user */
  const ordered = [...toasts].reverse();

  return (
    <div
      className={cn(
        /* Above BOTH modal layers (z-95 / nested z-100) and the confirm host
           (z-105). Toasts are the only channel some flows have for reporting a
           failure — at the old z-90, a "give the product a name" error fired
           from inside the product modal rendered behind the modal itself, so
           Save appeared to silently do nothing. The feedback layer must be the
           top layer, always. */
        "pointer-events-none fixed inset-x-0 z-[110] flex justify-center",
        "top-[max(0.75rem,env(safe-area-inset-top,0px))]",
        "px-3 sm:px-4",
        "md:top-[max(1.15rem,env(safe-area-inset-top,0px))]",
      )}
      aria-live="polite"
      aria-relevant="additions"
    >
      <div className="ub-toast-stage relative w-full max-w-[22.5rem] sm:max-w-[24rem]">
        {ordered.map((t, i) => (
          <ToastIsland key={t.id} toast={t} depth={i} />
        ))}
      </div>
    </div>
  );
}

function ToastIsland({ toast: t, depth }: { toast: Toast; depth: number }) {
  const meta = TONE[t.tone] ?? TONE.info;
  const Icon = meta.icon;
  const [phase, setPhase] = useState<Phase>("enter");
  const start = useRef<{ x: number; y: number } | null>(null);
  const drag = useRef({ x: 0, y: 0 });
  const motionRef = useRef<HTMLDivElement>(null);
  const isFront = depth === 0;

  useEffect(() => {
    if (!isFront) {
      setPhase("shown");
      return;
    }
    const enterId = requestAnimationFrame(() => {
      requestAnimationFrame(() => setPhase("shown"));
    });
    const hold = t.tone === "danger" ? DANGER_HOLD_MS : HOLD_MS;
    const leaveTimer = window.setTimeout(() => setPhase("leave"), hold);
    const killTimer = window.setTimeout(() => dismissToast(t.id), hold + EXIT_MS);
    return () => {
      cancelAnimationFrame(enterId);
      window.clearTimeout(leaveTimer);
      window.clearTimeout(killTimer);
    };
  }, [t.id, isFront]);

  const close = useCallback(() => {
    setPhase("leave");
    window.setTimeout(() => dismissToast(t.id), EXIT_MS);
  }, [t.id]);

  function onPointerDown(e: React.PointerEvent) {
    if (!isFront) return;
    start.current = { x: e.clientX, y: e.clientY };
    drag.current = { x: 0, y: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!start.current || phase === "leave" || !isFront) return;
    const dx = e.clientX - start.current.x;
    const dy = e.clientY - start.current.y;
    drag.current = { x: dx, y: dy };
    const el = motionRef.current;
    if (!el) return;
    /* Top island: swipe up dismisses; horizontal with slight tilt */
    if (dy < -4 && Math.abs(dy) >= Math.abs(dx)) {
      el.style.transform = `translate3d(0, ${dy}px, 0) scale(${Math.max(0.9, 1 + dy / 380)})`;
      el.style.opacity = String(Math.max(0.15, 1 + dy / 90));
      el.style.filter = `blur(${Math.min(10, Math.abs(dy) / 22)}px)`;
    } else if (Math.abs(dx) > 8) {
      el.style.transform = `translate3d(${dx}px, 0, 0) rotate(${dx * 0.025}deg)`;
      el.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 170));
    }
  }

  function onPointerUp() {
    if (!isFront) return;
    const el = motionRef.current;
    const { x: dx, y: dy } = drag.current;
    start.current = null;
    if (dy < -48 || Math.abs(dx) > 80) {
      close();
      return;
    }
    if (el) {
      el.style.transform = "";
      el.style.opacity = "";
      el.style.filter = "";
    }
    drag.current = { x: 0, y: 0 };
  }

  return (
    <div
      /* Failures interrupt; the container's polite live region is right for
         everything else but would queue an error behind whatever the reader is
         mid-way through. role="alert" makes only the danger tone assertive. */
      role={t.tone === "danger" ? "alert" : undefined}
      className={cn("ub-toast-slot", isFront ? "relative z-10" : "ub-toast-slot--stack")}
      style={
        !isFront
          ? ({
              ["--stack-y" as string]: `${8 + (depth - 1) * 6}px`,
              ["--stack-scale" as string]: `${1 - depth * 0.05}`,
              ["--stack-opacity" as string]: `${Math.max(0.22, 1 - depth * 0.32)}`,
              zIndex: 10 - depth,
            } as React.CSSProperties)
          : undefined
      }
    >
      <div
        ref={motionRef}
        role="status"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ ["--toast-glow" as string]: meta.glow }}
        className={cn(
          "ub-toast-island pointer-events-auto w-full touch-pan-y select-none",
          phase === "enter" && "ub-toast-enter",
          phase === "shown" && "ub-toast-shown",
          phase === "leave" && "ub-toast-leave",
          !isFront && "pointer-events-none",
        )}
        data-tone={t.tone}
      >
        <span className="ub-toast-bloom" aria-hidden />

        <div className="ub-toast-shell">
          <span className="ub-toast-sheen" aria-hidden />

          <div className="relative flex items-center gap-2.5 py-2.5 pr-2 pl-2.5 sm:gap-3 sm:py-[11px] sm:pr-2.5 sm:pl-3">
            <span className={cn("ub-toast-mark", meta.ink)} aria-hidden>
              <span className={cn("ub-toast-mark-dot", meta.mark)} />
              <Icon
                className="ub-toast-glyph relative z-[1] size-[15px] sm:size-4"
                strokeWidth={2.5}
              />
            </span>

            <p className="ub-toast-copy min-w-0 flex-1 text-[13px] leading-[1.35] font-semibold tracking-[-0.015em] text-ink sm:text-[13.5px]">
              {t.msg}
            </p>

            {isFront ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  close();
                }}
                aria-label="Dismiss"
                className="ub-toast-dismiss"
              >
                <X className="size-3.5" strokeWidth={2.25} />
              </button>
            ) : (
              <span className="w-[1.875rem] shrink-0" aria-hidden />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
