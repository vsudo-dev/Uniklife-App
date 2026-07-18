"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

type ScrollState = {
  canUp: boolean;
  canDown: boolean;
  overflow: boolean;
  thumbTop: number;
  thumbH: number;
};

const INITIAL: ScrollState = {
  canUp: false,
  canDown: false,
  overflow: false,
  thumbTop: 0,
  thumbH: 0,
};

/**
 * Sidebar / rail scroll region with Framer-style affordances:
 * - Soft top/bottom fades when more content exists
 * - Thin position track (always when overflow) so users know depth
 * - “More” chip when options are cut off below
 * Native scrollbar stays hidden (no OS chrome).
 */
export function NavScrollArea({
  children,
  className,
  contentClassName,
  showMoreHint = true,
}: {
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
  /** Bottom “More” pill when content continues below */
  showMoreHint?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<ScrollState>(INITIAL);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;

    const { scrollTop, scrollHeight, clientHeight } = el;
    const overflow = scrollHeight > clientHeight + 4;
    const maxScroll = Math.max(1, scrollHeight - clientHeight);
    const canUp = overflow && scrollTop > 3;
    const canDown = overflow && scrollTop < maxScroll - 3;

    /* Thumb is positioned inside the inset track (top-2 / bottom-2). */
    const trackH = Math.max(0, clientHeight - 16);
    const ratio = scrollHeight > 0 ? clientHeight / scrollHeight : 1;
    const thumbH = overflow ? Math.min(trackH, Math.max(22, trackH * ratio)) : 0;
    const thumbTop = overflow
      ? (scrollTop / maxScroll) * Math.max(0, trackH - thumbH)
      : 0;

    setState((prev) => {
      if (
        prev.canUp === canUp &&
        prev.canDown === canDown &&
        prev.overflow === overflow &&
        Math.abs(prev.thumbTop - thumbTop) < 0.5 &&
        Math.abs(prev.thumbH - thumbH) < 0.5
      ) {
        return prev;
      }
      return { canUp, canDown, overflow, thumbTop, thumbH };
    });
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    measure();
    el.addEventListener("scroll", measure, { passive: true });

    const ro = new ResizeObserver(() => {
      // Coalesce observer storms (layout thrash can fire many times)
      requestAnimationFrame(measure);
    });
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);

    window.addEventListener("resize", measure, { passive: true });
    return () => {
      el.removeEventListener("scroll", measure);
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  /* One delayed re-measure after mount (nav lists often paint late). Content growth is covered by ResizeObserver above. */
  useEffect(() => {
    const id = requestAnimationFrame(measure);
    const t = window.setTimeout(measure, 160);
    return () => {
      cancelAnimationFrame(id);
      window.clearTimeout(t);
    };
  }, [measure]);

  return (
    <div className={cn("relative min-h-0 flex-1", className)}>
      <div
        ref={ref}
        className={cn("scroll-panel scroll-panel-nav h-full min-h-0", contentClassName)}
      >
        {children}
      </div>

      {/* Top fade — more content above */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 z-[1] h-8",
          "bg-gradient-to-b from-[var(--rail-bg,var(--card))] via-[var(--rail-bg,var(--card))]/70 to-transparent",
          "transition-opacity duration-200",
          state.canUp ? "opacity-100" : "opacity-0",
        )}
      />

      {/* Bottom fade + “More” — more nav options below */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 z-[1] flex h-12 flex-col items-center justify-end",
          "transition-opacity duration-200",
          state.canDown ? "opacity-100" : "opacity-0",
        )}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-[var(--rail-bg,var(--card))] via-[var(--rail-bg,var(--card))]/85 to-transparent" />
        {showMoreHint ? (
          <span
            className={cn(
              "relative mb-1.5 inline-flex items-center gap-0.5 rounded-full",
              "border border-line/90 bg-card/95 px-2 py-0.5",
              "text-[10px] font-bold tracking-wide text-ink-3 uppercase",
              "shadow-soft backdrop-blur-sm",
            )}
          >
            <ChevronDown className="size-3 opacity-80" strokeWidth={2.4} />
            More
          </span>
        ) : null}
      </div>

      {/* Thin position track — always visible when overflow (no OS bar) */}
      {state.overflow ? (
        <div
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-2 right-1 bottom-2 z-[2] w-[3px]",
            "rounded-full bg-line/80",
          )}
        >
          <div
            className="absolute inset-x-0 w-full rounded-full bg-ink-3/50 dark:bg-ink-3/60"
            style={{
              top: state.thumbTop,
              height: state.thumbH,
            }}
          />
        </div>
      ) : null}
    </div>
  );
}
