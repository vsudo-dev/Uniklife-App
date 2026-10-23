/**
 * Modern in-app feedback — replaces RN Alert.alert.
 * Imperative API; host is FeedbackProvider at app root.
 */

import { friendlyError } from "./friendly-error";

export type ToastTone = "success" | "danger" | "info" | "warning" | "neutral" | "ai";

/** Inline secondary action inside a toast (e.g. a one-tap "Retry"). */
export type ToastAction = { label: string; onPress: () => void };

export type ToastInput = {
  title: string;
  message?: string;
  tone?: ToastTone;
  /** ms — default 2800 (longer when an action is present) */
  duration?: number;
  action?: ToastAction;
};

export type ConfirmInput = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger = destructive primary */
  tone?: "brand" | "danger" | "success" | "warning";
  icon?: string;
};

export type DialogInput = {
  title: string;
  message?: string;
  buttonLabel?: string;
  tone?: ToastTone;
};

type ToastItem = ToastInput & { id: string };

type FeedbackHost = {
  showToast: (t: ToastItem) => void;
  showConfirm: (c: ConfirmInput) => Promise<boolean>;
  showDialog: (d: DialogInput) => Promise<void>;
};

let host: FeedbackHost | null = null;

export function registerFeedbackHost(h: FeedbackHost | null) {
  host = h;
}

function uid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function ensureHost(): FeedbackHost {
  if (!host) {
    // Dev fallback — never crash
    return {
      showToast: (t) => {
        if (__DEV__) console.log("[toast]", t.tone, t.title, t.message ?? "");
      },
      showConfirm: async () => false,
      showDialog: async () => {},
    };
  }
  return host;
}

/**
 * Last line of defence against an infrastructure name reaching a customer.
 *
 * The app's own copy never names the backend vendor, but many toasts show
 * `error.message` straight from the client library, and those strings are the
 * vendor's own ("Supabase Auth server"). They appear only on rare failure paths,
 * which is why they would never be caught in review — and a failure is the worst
 * moment to show someone the plumbing.
 *
 * Applied where every message becomes visible, so no call site can forget it.
 */
function scrubVendor(text?: string): string | undefined {
  if (!text || !/supabase/i.test(text)) return text;
  return text
    .replace(/\bSupabase\b/g, "the service")
    .replace(/\bsupabase\b/g, "the service")
    .replace(/\bthe service\s+the service\b/gi, "the service")
    .replace(/^the service\b/, "The service");
}

/** Soft floating toast — primary feedback for success/error/info. */
export function toast(
  title: string,
  tone: ToastTone = "neutral",
  message?: string,
  duration?: number,
  action?: ToastAction,
) {
  ensureHost().showToast({
    id: uid(),
    title: scrubVendor(title) ?? title,
    /* A danger toast's detail line is often a raw client-library message
       ("JWT expired", "duplicate key value…"). Map it to plain words; drop it
       when it is only plumbing — the title already says what failed. */
    message: scrubVendor(
      tone === "danger" && message ? friendlyError(message, "") || undefined : message,
    ),
    tone,
    duration,
    action,
  });
}

export const toastSuccess = (title: string, message?: string) =>
  toast(title, "success", message);
export const toastError = (title: string, message?: string) =>
  toast(title, "danger", message);

/** List screens never paint an error as layout. Toast only after pull-to-refresh. */
export function toastRefreshError(message?: string) {
  toastError("Couldn’t refresh", message);
}
export const toastInfo = (title: string, message?: string) =>
  toast(title, "info", message);
export const toastWarn = (title: string, message?: string) =>
  toast(title, "warning", message);
/** AI-generated insight / result (brand AI purple). */
export const toastAi = (title: string, message?: string) =>
  toast(title, "ai", message);

/**
 * Recoverable error — never a dead end. Explains gently and shows a one-tap
 * Retry inside the toast. Stays a little longer so the action is reachable.
 */
export function toastRetry(
  title: string,
  message: string,
  onRetry: () => void,
  tone: ToastTone = "danger",
) {
  toast(title, tone, message, 7000, { label: "Retry", onPress: onRetry });
}

/**
 * Modern confirm sheet. Resolves true if user confirms.
 * Drop-in for Alert.alert with Cancel / Confirm buttons.
 */
export function confirm(input: ConfirmInput): Promise<boolean> {
  return ensureHost().showConfirm(input);
}

/**
 * Single-action dialog (replaces Alert.alert with one OK button).
 * Prefer toast() for short feedback; use dialog for longer copy.
 */
export function dialog(input: DialogInput): Promise<void> {
  return ensureHost().showDialog(input);
}

/**
 * Compatibility helper — maps classic Alert.alert(title, msg?) patterns.
 * Prefer toast / confirm / dialog at call sites for clarity.
 */
export function notice(
  title: string,
  message?: string,
  tone: ToastTone = "info",
) {
  // Short messages → toast; longer → dialog
  const long = (message?.length ?? 0) > 90 || (title.length > 40 && message);
  if (long) {
    void dialog({ title, message, tone });
  } else {
    toast(title, tone, message);
  }
}
