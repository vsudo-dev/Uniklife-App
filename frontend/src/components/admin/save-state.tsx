"use client";

/**
 * "Did that save?"
 *
 * THE COMPLAINT THIS ANSWERS
 *
 * Staff could not tell. An audit of the admin found 28 save handlers, 15 of
 * which left the editor exactly as it was after a successful write — same
 * fields, same values, same button — with a toast as the only signal. A toast
 * is gone in four seconds and is easy to miss while you are still looking at
 * the field you just typed in. One handler had no feedback at all.
 *
 * TWO SHAPES, TWO ANSWERS
 *
 * An editor OVER A LIST should close and return you to the list, where the row
 * now shows what you typed. The row is the confirmation, and it does not fade.
 *
 * A SETTINGS PANEL has nothing to close, so the button itself has to carry the
 * state: "Save changes" → "Saving…" → "Saved", and then disabled until
 * something actually changes again. A button you cannot press because there is
 * nothing to save is a stronger statement than any message: it means the screen
 * and the database agree.
 *
 * WHY DIRTY TRACKING IS PART OF THIS
 *
 * Without it, "Saved" is just a label that appears and leaves, and an
 * always-pressable Save invites the second, anxious click that made people
 * unsure in the first place. With it, the control answers the question at any
 * moment, not only in the seconds after a click.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Loader2 } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type SaveStatus = "idle" | "saving" | "saved" | "error";

/**
 * Save state for one panel.
 *
 * `run` takes the save itself and returns whether it succeeded, so a failed
 * write never shows "Saved" — the single most damaging thing this component
 * could get wrong.
 */
export function useSaveState(options?: { savedForMs?: number }) {
  const savedForMs = options?.savedForMs ?? 2600;
  const [status, setStatus] = useState<SaveStatus>("idle");
  const [dirty, setDirty] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  /** Call from every onChange. Cheap, idempotent, and what re-arms the button. */
  const markDirty = useCallback(() => {
    setDirty(true);
    setStatus((s) => (s === "saved" ? "idle" : s));
  }, []);

  const run = useCallback(
    async (fn: () => Promise<boolean | void>): Promise<boolean> => {
      if (timer.current) clearTimeout(timer.current);
      setStatus("saving");
      try {
        const ok = (await fn()) !== false;
        setStatus(ok ? "saved" : "error");
        if (ok) {
          setDirty(false);
          /* "Saved" fades back to a resting state; the button stays disabled
             because nothing is dirty, which is the durable half of the signal. */
          timer.current = setTimeout(() => setStatus("idle"), savedForMs);
        }
        return ok;
      } catch {
        setStatus("error");
        return false;
      }
    },
    [savedForMs],
  );

  return { status, dirty, markDirty, setDirty, run };
}

/**
 * The button that says what happened.
 *
 * Disabled when there is nothing to save — see the note above on why that is
 * the point rather than a nicety. `alwaysEnabled` exists for the few panels
 * whose inputs are too scattered to track honestly; better an always-live
 * button than a dirty flag that lies.
 */
export function SaveButton({
  status,
  dirty,
  onClick,
  label = "Save changes",
  savedLabel = "Saved",
  alwaysEnabled = false,
  className,
}: {
  status: SaveStatus;
  dirty: boolean;
  onClick: () => void;
  label?: string;
  savedLabel?: string;
  alwaysEnabled?: boolean;
  className?: string;
}) {
  const saving = status === "saving";
  const saved = status === "saved";
  const disabled = saving || (!alwaysEnabled && !dirty && !saved);

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-live="polite"
      className={cn(
        btn(saved ? "soft" : "primary", "sm", "gap-1.5"),
        saved && "text-success",
        disabled && "cursor-not-allowed opacity-60",
        className,
      )}
    >
      {saving ? (
        <>
          <Loader2 className="size-3.5 animate-spin" />
          Saving…
        </>
      ) : saved ? (
        <>
          <Check className="size-3.5" />
          {savedLabel}
        </>
      ) : (
        label
      )}
    </button>
  );
}

/**
 * A row on a list that was just saved, marked so.
 *
 * The other half of the answer for editors that close: you land back on the
 * list and the row you changed is lit for a moment, so the eye finds it without
 * reading. Returns the class to spread on the row.
 */
export function useJustSaved(forMs = 3200) {
  const [id, setId] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const mark = useCallback(
    (next: string | null) => {
      if (timer.current) clearTimeout(timer.current);
      setId(next);
      if (next) timer.current = setTimeout(() => setId(null), forMs);
    },
    [forMs],
  );

  const classFor = useCallback(
    (rowId: string) =>
      rowId && rowId === id
        ? "ring-2 ring-success/50 bg-success/[0.06] transition-[background-color,box-shadow] duration-500"
        : "",
    [id],
  );

  return { justSavedId: id, markSaved: mark, classFor };
}
