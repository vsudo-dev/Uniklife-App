"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "@/components/ui/icons";
import { lockBodyScroll, onKeyWhileOpen } from "@/lib/dom";
import { cn } from "@/lib/utils";

/* Responsive dialog — centered fade+scale on desktop, slide-up sheet on mobile.
   Portaled to document.body so feed cards / z-index stacks never trap the overlay
   under neighboring posts. */
export function Modal({
  open,
  onClose,
  title,
  sub,
  icon,
  iconClass,
  children,
  footer,
  className,
  size = "md",
  layer = "default",
  /** Full control of body layout — no default padding / scroll wrapper.
      Use for complex sheets (onboarding) that manage their own sticky chrome. */
  bare = false,
  hideHandle = false,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  sub?: string;
  /** Small mark shown beside the title — pass an icon element. */
  icon?: React.ReactNode;
  /** Tint for that mark; defaults to the brand wash. */
  iconClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
  size?: "sm" | "md" | "lg" | "xl";
  /** Use "nested" when opening over another modal (e.g. crop editor). */
  layer?: "default" | "nested";
  bare?: boolean;
  hideHandle?: boolean;
}) {
  const [mounted, setMounted] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const unlock = lockBodyScroll();
    const offKey = onKeyWhileOpen((e) => {
      if (e.key === "Escape") onClose();
    });
    return () => {
      unlock();
      offKey();
    };
  }, [open, onClose]);

  /**
   * The focus management `aria-modal` was already promising.
   *
   * The attribute told screen readers a trap existed; nothing implemented it.
   * Keyboard focus stayed on the trigger behind the overlay, so Tab walked
   * the page underneath the dialog — for all thirty-nine consumers of this
   * component. Three duties, standard shape: move focus in on open, keep Tab
   * cycling inside, hand focus back to the trigger on close.
   */
  useEffect(() => {
    /* `mounted` is a dependency, not just a guard: a dialog rendered open from
       its very first mount runs this effect before the portal exists (the
       mount-gate still returns null), so panelRef is empty and nothing gets
       focused — and with only [open] in the deps it never ran again. Keying on
       `mounted` re-fires it on the render where the panel is actually in the
       DOM. */
    if (!open || !mounted) return;
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const focusables = () =>
      panel
        ? Array.from(
            panel.querySelectorAll<HTMLElement>(
              'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
            ),
          ).filter((el) => el.offsetParent !== null)
        : [];
    // Initial focus: the first control, else the panel itself.
    const first = focusables()[0];
    if (first) first.focus();
    else panel?.focus();

    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== "Tab" || !panel) return;
      const els = focusables();
      if (els.length === 0) {
        e.preventDefault();
        return;
      }
      const firstEl = els[0];
      const lastEl = els[els.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === firstEl || !panel.contains(active))) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && active === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      previouslyFocused?.focus?.();
    };
  }, [open, mounted]);

  if (!open || !mounted || typeof document === "undefined") return null;

  const node = (
    <div
      className={cn(
        "fixed inset-0 flex items-end justify-center sm:items-center sm:p-4",
        /* Above feed cards, sticky chrome, and bottom nav */
        layer === "nested" ? "z-[100]" : "z-[95]",
      )}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="animate-overlay absolute inset-0 bg-overlay backdrop-blur-sm"
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={cn(
          "animate-sheet relative z-[1] flex max-h-[92dvh] w-full flex-col rounded-t-[28px] border border-line bg-card shadow-lift outline-none",
          "sm:animate-dialog sm:rounded-[24px]",
          size === "sm" && "sm:max-w-sm",
          size === "md" && "sm:max-w-lg",
          size === "lg" && "sm:max-w-2xl",
          size === "xl" && "sm:max-w-3xl",
          className,
        )}
      >
        {/* Mobile sheet handle — skip when bare consumers draw their own chrome */}
        {!hideHandle && (
          <div className="flex justify-center pt-2 sm:hidden" aria-hidden>
            <span className="h-1 w-10 rounded-full bg-line-strong" />
          </div>
        )}

        {!bare && (title || sub) && (
          <div className="flex items-start justify-between gap-3 border-b border-line px-5 pt-3 pb-4 sm:pt-5">
            <div className="flex min-w-0 items-start gap-3">
              {/* Optional mark. A dialog that creates something reads better with
                  the thing it creates shown beside the title — and it gives the
                  header a left edge for the subtitle to align to. */}
              {icon && (
                <span
                  className={cn(
                    "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl",
                    iconClass ?? "bg-brand/10 text-brand",
                  )}
                  aria-hidden
                >
                  {icon}
                </span>
              )}
              <div className="min-w-0">
                {title && (
                  <h2 className="text-[17px] font-black tracking-tight text-ink">{title}</h2>
                )}
                {sub && <p className="mt-0.5 text-xs leading-relaxed text-ink-3">{sub}</p>}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-card-2 text-ink-2 transition hover:bg-line hover:text-ink"
            >
              <X className="size-4" />
            </button>
          </div>
        )}
        {bare ? (
          children
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        )}
        {!bare && footer && <div className="border-t border-line p-4">{footer}</div>}
      </div>
    </div>
  );

  return createPortal(node, document.body);
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink-2">{label}</span>
        {hint && <span className="text-[11px] text-ink-3">{hint}</span>}
      </span>
      {children}
    </label>
  );
}
