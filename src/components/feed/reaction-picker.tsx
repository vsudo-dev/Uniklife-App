"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ThumbsUp } from "lucide-react";
import { REACTION_UI } from "@/components/feed/reaction-summary";
import { setReaction, toggleLike, type FeedPost, type Reaction } from "@/lib/store";
import { cn } from "@/lib/utils";

const EDGE = 10; // viewport safe padding
const TRAY_GAP = 8; // gap above trigger

type TrayPos = { left: number; top: number; ready: boolean };

/**
 * Reaction control — LinkedIn / Facebook / X mobile craft:
 * - Tap → toggle Like
 * - Long-press (touch) / hover (desktop) → reaction tray
 * - Tray is portaled + viewport-clamped so it never clips off-screen
 */
export function ReactionButton({
  post,
  className,
  labelClassName,
  showLabel = true,
  compact = false,
}: {
  post: FeedPost;
  className?: string;
  labelClassName?: string;
  showLabel?: boolean;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<TrayPos>({ left: 0, top: 0, ready: false });
  const [mounted, setMounted] = useState(false);

  const rootRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const trayRef = useRef<HTMLDivElement>(null);
  const hoverTimer = useRef<number | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);
  const ignoreClick = useRef(false);

  const current = post.liked
    ? (REACTION_UI.find((r) => r.id === (post.reaction ?? "like")) ?? REACTION_UI[0])
    : null;
  const CurrentIcon = current?.icon ?? ThumbsUp;

  useEffect(() => {
    setMounted(true);
  }, []);

  const clearHoverTimer = () => {
    if (hoverTimer.current != null) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  };

  const clearLongPress = () => {
    if (longPressTimer.current != null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const closePicker = useCallback(() => {
    clearHoverTimer();
    setOpen(false);
    setPos((p) => ({ ...p, ready: false }));
  }, []);

  const openPicker = useCallback(() => {
    setOpen(true);
  }, []);

  /** Place tray above the trigger, fully inside the viewport. */
  const placeTray = useCallback(() => {
    const btn = btnRef.current;
    const tray = trayRef.current;
    if (!btn || !tray) return;

    const br = btn.getBoundingClientRect();
    // Prefer layout size — more stable while measure class has opacity 0
    const tw = tray.offsetWidth || tray.getBoundingClientRect().width;
    const th = tray.offsetHeight || tray.getBoundingClientRect().height;
    if (tw < 8 || th < 8) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;

    // Prefer centered on trigger
    let left = br.left + br.width / 2 - tw / 2;
    // Clamp horizontally so the full pill stays on-screen
    left = Math.max(EDGE, Math.min(left, vw - tw - EDGE));

    // Prefer above the button
    let top = br.top - th - TRAY_GAP;
    // If not enough room above, place below
    if (top < EDGE) {
      top = Math.min(br.bottom + TRAY_GAP, vh - th - EDGE);
    }
    // Final vertical clamp
    top = Math.max(EDGE, Math.min(top, vh - th - EDGE));

    setPos({ left, top, ready: true });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    placeTray();
    // Second frame: measure after tray paints at full size
    const id = requestAnimationFrame(() => placeTray());
    return () => cancelAnimationFrame(id);
  }, [open, placeTray]);

  useEffect(() => {
    if (!open) return;
    function onResize() {
      placeTray();
    }
    function onScroll() {
      // Keep tray aligned while feed scrolls; if trigger leaves viewport, close
      const btn = btnRef.current;
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      const vh = window.innerHeight;
      if (r.bottom < 0 || r.top > vh) {
        closePicker();
        return;
      }
      placeTray();
    }
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open, placeTray, closePicker]);

  // Outside press / Escape
  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent | TouchEvent) {
      const t = e.target as Node;
      if (rootRef.current?.contains(t)) return;
      if (trayRef.current?.contains(t)) return;
      closePicker();
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") closePicker();
    }
    const t = window.setTimeout(() => {
      document.addEventListener("mousedown", onDoc, true);
      document.addEventListener("touchstart", onDoc, true);
    }, 0);
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("mousedown", onDoc, true);
      document.removeEventListener("touchstart", onDoc, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, closePicker]);

  useEffect(
    () => () => {
      clearHoverTimer();
      clearLongPress();
    },
    [],
  );

  function pick(r: Reaction) {
    setReaction(post.id, r);
    closePicker();
    ignoreClick.current = true;
    window.setTimeout(() => {
      ignoreClick.current = false;
    }, 300);
  }

  function onMainClick(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (ignoreClick.current || longPressed.current) {
      longPressed.current = false;
      return;
    }
    if (open) {
      closePicker();
      return;
    }
    toggleLike(post.id);
  }

  const isTouchHoverDevice = () => {
    try {
      return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    } catch {
      return true;
    }
  };

  const tray = open && mounted
    ? createPortal(
        <div
          ref={trayRef}
          role="menu"
          aria-label="Choose reaction"
          className={cn(
            "ub-rx-tray fixed z-[100] touch-manipulation",
            pos.ready ? "ub-rx-tray--in" : "ub-rx-tray--measure",
          )}
          style={{
            left: pos.left,
            top: pos.top,
          }}
          onMouseEnter={() => {
            if (!isTouchHoverDevice()) return;
            clearHoverTimer();
          }}
          onMouseLeave={() => {
            if (!isTouchHoverDevice()) return;
            clearHoverTimer();
            hoverTimer.current = window.setTimeout(() => closePicker(), 140);
          }}
        >
          <div className="ub-rx-tray-inner">
            {REACTION_UI.map((r, i) => {
              const Icon = r.icon;
              const active = post.liked && post.reaction === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="menuitem"
                  aria-label={r.label}
                  title={r.label}
                  style={{ animationDelay: `${40 + i * 28}ms` }}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    pick(r.id);
                  }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                  }}
                  className={cn(
                    "ub-rx-tray-item group relative flex flex-col items-center justify-center",
                    "size-10 sm:size-9",
                    "rounded-full transition-transform duration-150",
                    "active:scale-90 sm:hover:scale-125 sm:hover:bg-card-2",
                    active && "bg-card-2 ring-1 ring-brand/20",
                  )}
                >
                  <Icon
                    className={cn(
                      "size-[18px] sm:size-4",
                      r.cls,
                      active && r.fill,
                    )}
                    strokeWidth={2.35}
                  />
                  {/* Tooltip label — desktop only */}
                  <span className="pointer-events-none absolute -top-7 hidden rounded-md bg-ink px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-card opacity-0 transition group-hover:opacity-100 sm:block">
                    {r.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>,
        document.body,
      )
    : null;

  return (
    <div
      ref={rootRef}
      className={cn("relative min-w-0", className)}
      onMouseEnter={() => {
        if (!isTouchHoverDevice()) return;
        clearHoverTimer();
        hoverTimer.current = window.setTimeout(() => openPicker(), 260);
      }}
      onMouseLeave={() => {
        if (!isTouchHoverDevice()) return;
        clearHoverTimer();
        hoverTimer.current = window.setTimeout(() => closePicker(), 140);
      }}
    >
      <button
        ref={btnRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={current ? current.label : "Like"}
        onClick={onMainClick}
        onContextMenu={(e) => {
          e.preventDefault();
          openPicker();
        }}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse") return;
          longPressed.current = false;
          clearLongPress();
          longPressTimer.current = window.setTimeout(() => {
            longPressed.current = true;
            openPicker();
            longPressTimer.current = null;
            try {
              navigator.vibrate?.(8);
            } catch {
              /* ignore */
            }
          }, 320);
        }}
        onPointerUp={clearLongPress}
        onPointerCancel={clearLongPress}
        onPointerLeave={clearLongPress}
        className={cn(
          "flex w-full min-w-0 items-center justify-center gap-1 rounded-lg font-semibold transition",
          "hover:bg-card-2 active:scale-[0.98]",
          compact ? "gap-0.5 py-1.5 text-[11px]" : "gap-1.5 py-2 text-xs",
          current ? current.cls : "text-ink-2 hover:text-ink",
        )}
      >
        <CurrentIcon
          className={cn(
            "shrink-0",
            compact ? "size-3.5" : "size-4",
            post.liked && "animate-pop",
            current?.fill,
          )}
        />
        {showLabel && (
          <span className={cn("hidden truncate sm:inline", labelClassName)}>
            {current ? current.label : "Like"}
          </span>
        )}
      </button>

      {tray}
    </div>
  );
}
