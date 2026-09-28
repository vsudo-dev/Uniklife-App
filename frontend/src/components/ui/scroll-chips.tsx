"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * One horizontal row of chips / pills / sub-tabs that never clips a label.
 *
 * - Children never shrink or wrap (`shrink-0` + `nowrap` are forced on every
 *   direct child), so a long label makes the row scroll instead of turning
 *   into "Photography & Videograph…".
 * - Scrolls with touch, trackpad and a plain mouse wheel (vertical wheel is
 *   translated to horizontal while the row can still move that way).
 * - Edge fades appear only on the side that has more to reveal. They are a
 *   mask, not a painted gradient, so they work on any background.
 * - The active chip — any child marked `aria-pressed="true"`,
 *   `aria-selected="true"`, `aria-current` or `data-active="true"` — is
 *   scrolled into view whenever `activeKey` changes (and on mount).
 */
export function ScrollChips({
  children,
  className,
  activeKey,
  as: Tag = "div",
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
  /** Changes whenever the selection changes; drives scroll-into-view. */
  activeKey?: string | number | null;
  as?: "div" | "nav";
} & Omit<React.HTMLAttributes<HTMLElement>, "children" | "className">) {
  const ref = useRef<HTMLElement | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const left = max > 2 && el.scrollLeft > 2;
    const right = max > 2 && el.scrollLeft < max - 2;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(() => requestAnimationFrame(measure));
    ro.observe(el);

    /* A mouse wheel only scrolls vertically. Translate it while the row can
       still move in that direction; at either end let the page scroll. */
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 2) return;
      const next = el.scrollLeft + e.deltaY;
      if ((e.deltaY < 0 && el.scrollLeft <= 0) || (e.deltaY > 0 && el.scrollLeft >= max)) return;
      e.preventDefault();
      el.scrollLeft = Math.max(0, Math.min(max, next));
    };
    el.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      el.removeEventListener("scroll", measure);
      el.removeEventListener("wheel", onWheel);
      ro.disconnect();
    };
  }, [measure]);

  /* Keep the selected chip on screen — scroll the row only, never the page. */
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const active = el.querySelector<HTMLElement>(
      ':scope > [aria-pressed="true"], :scope > [aria-selected="true"], :scope > [aria-current]:not([aria-current="false"]), :scope > [data-active="true"]',
    );
    if (!active) return;
    const pad = 24;
    /* The row is `relative`, so offsetLeft is already measured from it. */
    const start = active.offsetLeft;
    const end = start + active.offsetWidth;
    let target = el.scrollLeft;
    if (start - pad < el.scrollLeft) target = start - pad;
    else if (end + pad > el.scrollLeft + el.clientWidth) target = end + pad - el.clientWidth;
    if (target !== el.scrollLeft) {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      el.scrollTo({ left: Math.max(0, target), behavior: reduced ? "auto" : "smooth" });
    }
  }, [activeKey]);

  const fade = 20;
  const mask =
    edges.left || edges.right
      ? `linear-gradient(to right, ${edges.left ? "transparent" : "#000"} 0, #000 ${
          edges.left ? fade : 0
        }px, #000 calc(100% - ${edges.right ? fade : 0}px), ${edges.right ? "transparent" : "#000"} 100%)`
      : undefined;

  return (
    <Tag
      ref={ref as React.Ref<HTMLDivElement>}
      {...rest}
      className={cn(
        "no-scrollbar relative flex min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain",
        "[&>*]:shrink-0 [&>*]:whitespace-nowrap",
        className,
      )}
      style={{ ...rest.style, maskImage: mask, WebkitMaskImage: mask }}
    >
      {children}
    </Tag>
  );
}
