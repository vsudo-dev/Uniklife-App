"use client";

/**
 * Razorpay Standard Checkout — client helpers. The KEY_SECRET is never here;
 * only the public key id (returned by the checkout function, or
 * NEXT_PUBLIC_RAZORPAY_KEY_ID) reaches the browser. Order creation and
 * signature verification happen server-side (checkout / verify-payment
 * edge functions).
 */

export type RazorpaySuccess = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

export type RazorpayOptions = {
  key: string;
  order_id: string;
  amount: number; // paise
  currency: string;
  name: string;
  description?: string;
  image?: string;
  prefill?: { name?: string; email?: string; contact?: string };
  notes?: Record<string, string>;
  theme?: { color?: string };
  /** Pre-select a method so checkout opens straight to it (UPI → its QR). */
  config?: {
    display?: {
      blocks?: Record<string, { name: string; instruments: { method: string }[] }>;
      sequence?: string[];
      preferences?: { show_default_blocks?: boolean };
    };
  };
  handler: (response: RazorpaySuccess) => void;
  modal?: { ondismiss?: () => void; confirm_close?: boolean };
  /** Called on a failed payment attempt (modal stays open for retry). */
  onFailed?: (reason: string) => void;
};

export type RazorpayMethod = "upi" | "card" | "netbanking" | "wallet";

/**
 * Open checkout directly on the method the user already chose in our UI, so it
 * reads as a continuation of our flow rather than a generic gateway screen.
 * Picking UPI lands straight on its QR + collect. Other methods stay reachable.
 */
export function methodConfig(method: RazorpayMethod): RazorpayOptions["config"] {
  return {
    display: {
      blocks: { chosen: { name: "Pay with", instruments: [{ method }] } },
      sequence: ["block.chosen"],
      preferences: { show_default_blocks: true },
    },
  };
}

type RazorpayInstance = {
  open: () => void;
  on: (event: "payment.failed", cb: (resp: { error?: { description?: string } }) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

const SRC = "https://checkout.razorpay.com/v1/checkout.js";
let loadPromise: Promise<boolean> | null = null;

/** Inject the Razorpay checkout script once; resolves true when ready. */
export function loadRazorpay(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (loadPromise) return loadPromise;
  loadPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(true));
      existing.addEventListener("error", () => resolve(false));
      if (window.Razorpay) resolve(true);
      return;
    }
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => {
      loadPromise = null;
      resolve(false);
    };
    document.body.appendChild(s);
  });
  return loadPromise;
}

/** Open the Razorpay Standard Checkout modal. Returns a cleanup-free promise. */
export async function openRazorpay(options: RazorpayOptions): Promise<{ ok: boolean; error?: string }> {
  const ready = await loadRazorpay();
  if (!ready || !window.Razorpay) return { ok: false, error: "Could not load Razorpay checkout" };
  const rzp = new window.Razorpay(options);
  rzp.on("payment.failed", (resp) => {
    // The modal stays open for the user to retry; just relay the reason.
    options.onFailed?.(resp?.error?.description || "Payment failed. Please try again.");
  });
  rzp.open();
  return { ok: true };
}
