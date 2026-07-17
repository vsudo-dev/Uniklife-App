"use client";

import { useEffect, useSyncExternalStore } from "react";
import { AlertTriangle, Info, Trash2, X } from "lucide-react";
import { btn } from "@/components/ui/button";
import {
  getConfirmState,
  resolveConfirm,
  subscribeConfirm,
  type ConfirmTone,
} from "@/lib/confirm";
import { lockBodyScroll, onKeyWhileOpen } from "@/lib/dom";
import { cn } from "@/lib/utils";

const TONE_UI: Record<
  ConfirmTone,
  {
    icon: typeof Trash2;
    chip: string;
    iconCls: string;
    confirmVariant: "danger" | "primary";
    defaultConfirm: string;
  }
> = {
  danger: {
    icon: Trash2,
    chip: "bg-danger/10 ring-1 ring-danger/15",
    iconCls: "text-danger",
    confirmVariant: "danger",
    defaultConfirm: "Delete",
  },
  warning: {
    icon: AlertTriangle,
    chip: "bg-warning/10 ring-1 ring-warning/20",
    iconCls: "text-warning",
    confirmVariant: "primary",
    defaultConfirm: "Continue",
  },
  primary: {
    icon: Info,
    chip: "bg-brand/10 ring-1 ring-brand/15",
    iconCls: "text-brand",
    confirmVariant: "primary",
    defaultConfirm: "Confirm",
  },
};

function useConfirm() {
  return useSyncExternalStore(subscribeConfirm, getConfirmState, () => null);
}

/**
 * Global themed confirm host — pair with confirmDialog() from @/lib/confirm.
 * Renders above modals; matches Modal sheet/dialog motion and platform tokens.
 */
export function ConfirmHost() {
  const state = useConfirm();
  const open = !!state?.open;

  useEffect(() => {
    if (!open) return;
    const unlock = lockBodyScroll();
    const offKey = onKeyWhileOpen((e) => {
      if (e.key === "Escape") resolveConfirm(false);
    });
    return () => {
      unlock();
      offKey();
    };
  }, [open, state?.id]);

  if (!state?.open && !state) return null;
  if (!state) return null;

  // Keep mounted briefly after resolve for fade (state may still have open:false).
  if (!state.open) return null;

  const tone = state.tone ?? "danger";
  const meta = TONE_UI[tone];
  const Icon = meta.icon;
  const confirmLabel = state.confirmLabel ?? meta.defaultConfirm;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-4"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
      aria-describedby={state.description ? "confirm-desc" : undefined}
    >
      <button
        type="button"
        aria-label="Dismiss"
        onClick={() => resolveConfirm(false)}
        className="animate-overlay absolute inset-0 bg-overlay backdrop-blur-sm"
      />
      <div
        className={cn(
          "animate-sheet relative w-full max-w-md overflow-hidden rounded-t-[28px] border border-line bg-card shadow-lift",
          "sm:animate-dialog sm:rounded-[24px]",
        )}
      >
        <div className="flex justify-center pt-2 sm:hidden" aria-hidden>
          <span className="h-1 w-10 rounded-full bg-line-strong" />
        </div>

        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-0 sm:pt-5">
          <span
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-2xl",
              meta.chip,
              meta.iconCls,
            )}
          >
            <Icon className="size-5 stroke-[2]" />
          </span>
          <button
            type="button"
            onClick={() => resolveConfirm(false)}
            aria-label="Close"
            className="icon-btn-sm -mr-1 -mt-0.5"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="space-y-2 px-5 pt-3 pb-5">
          <h2 id="confirm-title" className="text-base font-extrabold tracking-tight text-ink">
            {state.title}
          </h2>
          {state.description && (
            <p id="confirm-desc" className="text-[13px] leading-relaxed text-ink-3">
              {state.description}
            </p>
          )}
          {state.detail && (
            <p className="rounded-xl border border-line bg-card-2 px-3 py-2 text-[13px] font-semibold text-ink">
              {state.detail}
            </p>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-line p-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            className={btn("outline", "md", "w-full sm:w-auto sm:min-w-[6.5rem]")}
            onClick={() => resolveConfirm(false)}
          >
            {state.cancelLabel ?? "Cancel"}
          </button>
          <button
            type="button"
            autoFocus
            className={btn(meta.confirmVariant, "md", "w-full sm:w-auto sm:min-w-[6.5rem]")}
            onClick={() => resolveConfirm(true)}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
