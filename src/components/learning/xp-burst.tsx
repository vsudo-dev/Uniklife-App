"use client";

/**
 * Duolingo-style XP celebration — fire + floating +XP.
 * Platform gold, not cartoon chrome. One overlay at a time; the host queues.
 */

import { useEffect } from "react";
import { haptic } from "@/lib/haptics";
import { playToastSound } from "@/lib/toast-sound";
import { cn } from "@/lib/utils";
import type { XpBurst } from "@/lib/lms-xp";

export function XpBurstOverlay({
  burst,
  onDone,
}: {
  burst: XpBurst | null;
  onDone: () => void;
}) {
  useEffect(() => {
    if (!burst) return;
    haptic("success");
    playToastSound("success");
    const t = window.setTimeout(onDone, 1700);
    return () => window.clearTimeout(t);
  }, [burst, onDone]);

  if (!burst) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[90] flex items-end justify-center pb-[max(5.5rem,env(safe-area-inset-bottom))] sm:items-center sm:pb-0"
      role="status"
      aria-live="polite"
    >
      <div className="ub-xp-card relative flex items-center gap-3 overflow-hidden rounded-[22px] border border-gold/35 bg-card px-4 py-3 shadow-lift">
        <span className="ub-xp-glow" aria-hidden />
        <span className="ub-xp-flame relative grid size-12 shrink-0 place-items-center">
          <FlameMark />
        </span>
        <div className="min-w-0 pr-1">
          <p className="ub-xp-plus text-[22px] font-extrabold leading-none tracking-tight text-gold">
            +{burst.xp} XP
          </p>
          <p className="mt-1 text-[13px] font-bold text-ink">{burst.title}</p>
          <p className="text-[11px] font-medium text-ink-3">{burst.detail}</p>
        </div>
      </div>
      <style>{`
        .ub-xp-card {
          animation: ubXpIn 0.42s cubic-bezier(0.22, 1.2, 0.36, 1) both,
            ubXpOut 0.28s ease-in 1.42s forwards;
        }
        .ub-xp-plus {
          animation: ubXpPop 0.5s cubic-bezier(0.22, 1.4, 0.36, 1) both;
        }
        .ub-xp-flame {
          animation: ubXpFlicker 0.7s ease-in-out infinite alternate;
        }
        .ub-xp-glow {
          position: absolute;
          inset: -40%;
          background: radial-gradient(
            closest-side,
            color-mix(in srgb, #d97706 28%, transparent),
            transparent 70%
          );
          animation: ubXpGlow 1.4s ease-out both;
        }
        @keyframes ubXpIn {
          from { opacity: 0; transform: translateY(18px) scale(0.86); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes ubXpOut {
          to { opacity: 0; transform: translateY(-12px) scale(0.96); }
        }
        @keyframes ubXpPop {
          0% { transform: scale(0.6); }
          70% { transform: scale(1.12); }
          100% { transform: scale(1); }
        }
        @keyframes ubXpFlicker {
          from { transform: translateY(0) rotate(-4deg) scale(1); }
          to { transform: translateY(-3px) rotate(5deg) scale(1.06); }
        }
        @keyframes ubXpGlow {
          from { opacity: 0; }
          30% { opacity: 1; }
          to { opacity: 0.35; }
        }
      `}</style>
    </div>
  );
}

function FlameMark() {
  return (
    <svg
      width="36"
      height="36"
      viewBox="0 0 36 36"
      fill="none"
      aria-hidden
      className={cn("drop-shadow-[0_4px_10px_rgba(217,119,6,0.45)]")}
    >
      <path
        d="M18 3.2c1.4 4.2-.2 7.2-2.6 9.8-2.8 3-4.6 5.6-4.6 9.1 0 4.6 3.4 8.3 7.2 8.3 3.9 0 7.2-3.7 7.2-8.3 0-2.8-1-5.1-2.4-7.2 1.6 1.4 3.6 3.8 3.6 7.2 0 6.1-4.6 10.7-8.4 10.7S9.6 28.2 9.6 22.1c0-5.2 2.8-8.6 6.2-12.2C17.4 8.2 18.4 6.2 18 3.2Z"
        fill="#F59E0B"
      />
      <path
        d="M18.2 14.4c.6 2.2-.2 3.8-1.4 5.2-1.4 1.6-2.3 3-2.3 4.8 0 2.4 1.7 4.3 3.6 4.3 2 0 3.6-1.9 3.6-4.3 0-1.5-.6-2.8-1.4-4 1 .9 2.1 2.3 2.1 4 0 3.3-2.4 5.7-4.3 5.7s-4.3-2.4-4.3-5.7c0-2.7 1.5-4.6 3.4-6.6.9-.9 1.5-2 1-3.4Z"
        fill="#FDE68A"
      />
    </svg>
  );
}
