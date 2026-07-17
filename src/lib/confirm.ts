/* ---------------------------------------------------------------------------
   Themed confirm dialogs — replaces window.confirm / alert OS chrome.
   Mount <ConfirmHost /> once near <Toaster />.
--------------------------------------------------------------------------- */

export type ConfirmTone = "danger" | "primary" | "warning";

export type ConfirmOptions = {
  title: string;
  description?: string;
  /** Confirm button label (default depends on tone). */
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  /** Optional bold detail line under description (e.g. entity name). */
  detail?: string;
};

export type ConfirmState = ConfirmOptions & {
  id: string;
  open: boolean;
};

type Listener = () => void;

let state: ConfirmState | null = null;
let resolver: ((ok: boolean) => void) | null = null;
const listeners = new Set<Listener>();

function emit() {
  listeners.forEach((l) => l());
}

export function getConfirmState(): ConfirmState | null {
  return state;
}

export function subscribeConfirm(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Promise-based confirm — drop-in for `window.confirm`.
 * @example
 *   if (!(await confirmDialog({ title: "Delete plan?", tone: "danger" }))) return;
 */
export function confirmDialog(opts: ConfirmOptions): Promise<boolean> {
  // Dismiss any in-flight dialog as cancel.
  if (resolver) {
    const prev = resolver;
    resolver = null;
    prev(false);
  }

  const id =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `c_${Date.now()}`;

  return new Promise<boolean>((resolve) => {
    resolver = resolve;
    state = {
      id,
      open: true,
      title: opts.title,
      description: opts.description,
      detail: opts.detail,
      confirmLabel: opts.confirmLabel,
      cancelLabel: opts.cancelLabel ?? "Cancel",
      tone: opts.tone ?? "danger",
    };
    emit();
  });
}

/** Resolve current dialog (called by ConfirmHost). */
export function resolveConfirm(ok: boolean) {
  const r = resolver;
  resolver = null;
  state = state ? { ...state, open: false } : null;
  emit();
  // Clear payload after close animation frame so UI can animate out.
  if (typeof window !== "undefined") {
    window.setTimeout(() => {
      if (!resolver) {
        state = null;
        emit();
      }
    }, 200);
  } else {
    state = null;
  }
  r?.(ok);
}
