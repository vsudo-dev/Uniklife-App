/* ---------------------------------------------------------------------------
   Themed confirm dialogs — replaces window.confirm / alert OS chrome.
   Mount <ConfirmHost /> once near <Toaster />.
--------------------------------------------------------------------------- */

export type ConfirmTone = "danger" | "primary" | "warning";

/**
 * Icon vocabulary. Named rather than passed as a component so this module stays
 * framework-free — ConfirmHost maps each name to a lucide glyph.
 */
export type ConfirmIcon =
  | "trash"
  | "warning"
  | "info"
  | "edit"
  | "folder"
  | "lock"
  | "check";

export type ConfirmOptions = {
  title: string;
  description?: string;
  /** Confirm button label (default depends on tone). */
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
  /** Override the tone's default glyph. */
  icon?: ConfirmIcon;
  /** Optional bold detail line under description (e.g. entity name). */
  detail?: string;
  /**
   * Turns the dialog into a themed prompt (replaces window.prompt).
   * Use `promptDialog()` rather than setting this by hand.
   */
  input?: {
    label?: string;
    placeholder?: string;
    defaultValue?: string;
    maxLength?: number;
    /** Return an error string to block submission. */
    validate?: (value: string) => string | null;
  };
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
      icon: opts.icon,
      input: opts.input,
    };
    emit();
  });
}

/** Text value from the current prompt dialog (null when cancelled). */
let valueResolver: ((value: string | null) => void) | null = null;

/**
 * Promise-based prompt — the themed replacement for `window.prompt`, which
 * renders OS chrome ("localhost:3000 says") and can't be styled.
 *
 * @example
 *   const name = await promptDialog({ title: "New folder", input: { label: "Folder name" } });
 *   if (!name) return;
 */
export function promptDialog(
  opts: Omit<ConfirmOptions, "tone"> & { tone?: ConfirmTone },
): Promise<string | null> {
  if (valueResolver) {
    const prev = valueResolver;
    valueResolver = null;
    prev(null);
  }
  return new Promise<string | null>((resolve) => {
    valueResolver = resolve;
    void confirmDialog({
      ...opts,
      tone: opts.tone ?? "primary",
      icon: opts.icon ?? "edit",
      confirmLabel: opts.confirmLabel ?? "Save",
      input: opts.input ?? {},
    });
  });
}

/** Resolve a prompt with its typed value (called by ConfirmHost). */
export function resolvePrompt(value: string | null) {
  const r = valueResolver;
  valueResolver = null;
  r?.(value);
}

/** True while a prompt (not a plain confirm) is awaiting a value. */
export function hasPromptPending(): boolean {
  return valueResolver !== null;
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
