"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertTriangle,
  Check,
  FolderPlus,
  Info,
  Lock,
  PencilLine,
  Trash2,
  X,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import {
  getConfirmState,
  hasPromptPending,
  resolveConfirm,
  resolvePrompt,
  subscribeConfirm,
  type ConfirmIcon,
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

const ICONS: Record<ConfirmIcon, typeof Trash2> = {
  trash: Trash2,
  warning: AlertTriangle,
  info: Info,
  edit: PencilLine,
  folder: FolderPlus,
  lock: Lock,
  check: Check,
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
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const fieldRef = useRef<HTMLInputElement | null>(null);

  // Seed the prompt field each time a new dialog opens.
  const seed = state?.input?.defaultValue ?? "";
  useEffect(() => {
    if (!open) return;
    setValue(seed);
    setErr(null);
    // Pre-select a seeded value (rename) so typing replaces it, and keep the
    // filename stem selected — extensions are rarely what you're editing.
    const el = fieldRef.current;
    if (el && seed) {
      const dot = seed.lastIndexOf(".");
      el.setSelectionRange(0, dot > 0 ? dot : seed.length);
    }
  }, [open, state?.id, seed]);

  const cancel = useCallback(() => {
    // A prompt must settle its own promise as "cancelled" too.
    if (hasPromptPending()) resolvePrompt(null);
    resolveConfirm(false);
  }, []);

  const submit = useCallback(() => {
    if (state?.input) {
      const v = value.trim();
      const invalid = state.input.validate?.(v) ?? (v ? null : "This can’t be empty");
      if (invalid) {
        setErr(invalid);
        return;
      }
      resolvePrompt(v);
      resolveConfirm(true);
      return;
    }
    resolveConfirm(true);
  }, [state?.input, value]);

  useEffect(() => {
    if (!open) return;
    const unlock = lockBodyScroll();
    const offKey = onKeyWhileOpen((e) => {
      if (e.key === "Escape") cancel();
    });
    return () => {
      unlock();
      offKey();
    };
  }, [open, state?.id, cancel]);

  if (!state?.open && !state) return null;
  if (!state) return null;

  // Keep mounted briefly after resolve for fade (state may still have open:false).
  if (!state.open) return null;

  const tone = state.tone ?? "danger";
  const meta = TONE_UI[tone];
  const Icon = state.icon ? ICONS[state.icon] : meta.icon;
  const confirmLabel = state.confirmLabel ?? meta.defaultConfirm;

  return (
    <div
      /* Above both modal layers: confirms are routinely invoked FROM a modal
         (delete listing, withdraw requirement), and at z-90 the prompt rendered
         behind the very sheet that asked for it — unreachable, with scroll
         locked by both. Below the toaster (z-110) so failures still surface. */
      className="fixed inset-0 z-[105] flex items-end justify-center sm:items-center sm:p-4"
      // A prompt asks for input, so it isn't an alert — screen readers should
      // announce the field, not interrupt with the whole dialog body.
      role={state.input ? "dialog" : "alertdialog"}
      aria-modal="true"
      aria-labelledby="confirm-title"
      aria-describedby={state.description ? "confirm-desc" : undefined}
    >
      <button
        type="button"
        aria-label="Dismiss"
        onClick={cancel}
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
            onClick={cancel}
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

          {state.input && (
            <label className="block pt-1">
              {state.input.label && (
                <span className="text-[12px] font-semibold text-ink-2">{state.input.label}</span>
              )}
              <input
                ref={fieldRef}
                autoFocus
                value={value}
                maxLength={state.input.maxLength ?? 120}
                placeholder={state.input.placeholder}
                onChange={(e) => {
                  setValue(e.target.value);
                  if (err) setErr(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    submit();
                  }
                }}
                className="input mt-1 w-full"
                aria-invalid={!!err}
              />
              {err && <span className="mt-1 block text-[12px] font-medium text-danger">{err}</span>}
            </label>
          )}
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-line p-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            className={btn("outline", "md", "w-full sm:w-auto sm:min-w-[6.5rem]")}
            onClick={cancel}
          >
            {state.cancelLabel ?? "Cancel"}
          </button>
          <button
            type="button"
            autoFocus={!state.input}
            className={btn(meta.confirmVariant, "md", "w-full sm:w-auto sm:min-w-[6.5rem]")}
            onClick={submit}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
