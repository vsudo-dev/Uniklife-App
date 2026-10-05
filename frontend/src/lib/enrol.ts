"use client";

/**
 * Online enrolment: levels and paid courses paid through the one gateway an
 * admin has switched on (Razorpay, Cashfree or Instamojo).
 *
 * The browser never sees a price it can change: `enrol-checkout` snapshots the
 * price from `affiliate_offers`, checks the ladder / course audience, and opens
 * the gateway order. Access is granted by the gateway webhook, with
 * `enrol-verify` as the fallback the return page polls.
 *
 * The mobile app does not embed any gateway SDK; it opens /enrol/<offer> in the
 * system browser with `?return=<app deep link>` and refreshes on return.
 */

import { supabase } from "@/lib/supabase/client";
import { peekAffiliate, parseOfferLevel, type MemberLevelKey } from "@/lib/affiliates";

export type Gateway = "razorpay" | "cashfree" | "instamojo";

export type EnrolErrorCode =
  | "not_next_level"
  | "already_owned"
  | "not_in_group"
  | "no_gateway"
  | "gateway_error"
  | "not_found"
  | "unauthenticated";

export type CheckoutSession = {
  request_id: string;
  gateway: Gateway;
  amount_paise: number;
  currency: "INR";
  title: string;
  /** Gateway-hosted payment page (Razorpay Payment Link / Cashfree link / Instamojo longurl). Preferred when present. */
  payment_url?: string | null;
  razorpay?: { key_id: string; order_id: string; prefill: { name?: string; email?: string; contact?: string } };
  cashfree?: { payment_session_id: string; env: "sandbox" | "production" };
  instamojo?: { redirect_url: string };
};

export type VerifyResult = {
  status: "confirmed" | "awaiting_payment" | "failed" | "cancelled";
  kind: "membership" | "course" | "event";
  level?: string;
  course_slug?: string;
  /** Optional display fields; shown on the thank-you page when the backend sends them. */
  title?: string;
  course_title?: string;
  event_title?: string;
  event_slug?: string;
  event_id?: string;
  ticket_id?: string;
};

/** What each checkout error means to a member. */
export const ENROL_ERROR_TEXT: Record<EnrolErrorCode, string> = {
  not_next_level: "Levels go in order — BOSS, UBM, MSGB, SIP, VKM. You can enrol in the next level above yours.",
  already_owned: "You already have this — there is nothing more to pay.",
  not_in_group: "This course is only open to members of its programme.",
  no_gateway: "Online enrolment is not switched on right now. Please try again later or contact our team.",
  gateway_error: "The payment service did not respond. Please try again in a minute.",
  not_found: "This enrolment is not available any more.",
  unauthenticated: "Please sign in to enrol.",
};

export function enrolErrorText(code?: string | null, fallback?: string | null): string {
  if (code && code in ENROL_ERROR_TEXT) return ENROL_ERROR_TEXT[code as EnrolErrorCode];
  return fallback || "Something went wrong starting your enrolment. Please try again.";
}

/** Call an enrol edge function and return body or a code + message. */
async function callFn<T>(
  name: string,
  body: Record<string, unknown>,
): Promise<{ data?: T; code?: string; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke(name, { body });
  const json = (data ?? null) as { error?: string; code?: string } | null;
  if (json?.error) return { code: json.code, error: json.error };
  if (error) {
    let msg = error.message || "Request failed";
    let code: string | undefined;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === "function") {
        const b = (await ctx.json()) as { error?: string; code?: string };
        if (typeof b?.error === "string") msg = b.error;
        if (typeof b?.code === "string") code = b.code;
        if (!code && ctx.status === 401) code = "unauthenticated";
      }
    } catch {
      /* keep the generic message */
    }
    return { code, error: msg };
  }
  return { data: (data ?? {}) as T };
}

export function startCheckout(input: {
  offer?: string;
  /** Paid event ticket: the ticket type id, quantity and (optional) occurrence. */
  event?: { ticket: string; qty: number; occurrence?: string | null };
  affiliateCode?: string | null;
  returnUrl?: string | null;
}) {
  const aff = input.affiliateCode || peekAffiliate()?.code || undefined;
  return callFn<CheckoutSession>("enrol-checkout", {
    ...(input.event
      ? {
          kind: "event",
          event_ticket: input.event.ticket,
          qty: input.event.qty,
          ...(input.event.occurrence ? { occurrence: input.event.occurrence } : {}),
        }
      : { offer: input.offer }),
    ...(aff ? { affiliate_code: aff } : {}),
    ...(input.returnUrl ? { return_url: input.returnUrl } : {}),
  });
}

export function verifyEnrolment(requestId: string) {
  return callFn<VerifyResult>("enrol-verify", { request_id: requestId });
}

/* ---------------------------------------------------------------- offers -- */

export type EnrolOffer = {
  slug: string;
  title: string;
  kind: "membership" | "course";
  level: MemberLevelKey | null;
  courseId: string | null;
  priceInr: number;
  commissionKind: "percent" | "flat";
  commissionValue: number;
  maxCommissionInr: number | null;
};

const LEVEL_ORDER: MemberLevelKey[] = ["boss", "ubm", "msgb", "sip", "vkm"];

/** Active level + course offers (affiliate_offers is readable for active rows). */
export async function fetchEnrolOffers(): Promise<EnrolOffer[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("affiliate_offers")
    .select("slug,title,kind,level,course_id,price_inr,commission_kind,commission_value,max_commission_inr,active")
    .eq("active", true)
    .in("kind", ["membership", "course"]);
  if (error || !data) return [];
  return (data as Record<string, unknown>[])
    .map((r) => ({
      slug: String(r.slug ?? ""),
      title: String(r.title ?? ""),
      kind: (r.kind === "course" ? "course" : "membership") as EnrolOffer["kind"],
      level: parseOfferLevel(r.level),
      courseId: r.course_id == null ? null : String(r.course_id),
      priceInr: Number(r.price_inr) || 0,
      commissionKind: (r.commission_kind === "flat" ? "flat" : "percent") as EnrolOffer["commissionKind"],
      commissionValue: Number(r.commission_value) || 0,
      maxCommissionInr: r.max_commission_inr == null ? null : Number(r.max_commission_inr),
    }))
    .filter((o) => o.slug && o.priceInr > 0)
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level as MemberLevelKey) - LEVEL_ORDER.indexOf(b.level as MemberLevelKey));
}

export function commissionFor(o: Pick<EnrolOffer, "priceInr" | "commissionKind" | "commissionValue" | "maxCommissionInr">): number {
  const raw = o.commissionKind === "flat" ? o.commissionValue : (o.priceInr * o.commissionValue) / 100;
  const capped = o.maxCommissionInr != null ? Math.min(raw, o.maxCommissionInr) : raw;
  return Math.round(capped);
}

export function enrolHref(slug: string, extra?: Record<string, string | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(extra ?? {})) if (v) q.set(k, v);
  const qs = q.toString();
  return `/enrol/${encodeURIComponent(slug)}${qs ? `?${qs}` : ""}`;
}

/**
 * Where /enrol/done may send the member back to. Only the app's own deep-link
 * schemes or a same-origin path — never an arbitrary site (open redirect).
 */
export function safeReturn(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = raw.trim();
  if (/^(uniklife|unikbiz):\/\//i.test(v)) return v;
  if (v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\")) return v;
  if (typeof window !== "undefined") {
    try {
      const u = new URL(v);
      if (u.origin === window.location.origin) return u.pathname + u.search + u.hash;
    } catch {
      /* not a URL */
    }
  }
  return null;
}

/* --------------------------------------------------------------- loaders -- */

let razorpayPromise: Promise<boolean> | null = null;
export function loadRazorpay(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if ((window as unknown as { Razorpay?: unknown }).Razorpay) return Promise.resolve(true);
  if (razorpayPromise) return razorpayPromise;
  razorpayPromise = new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => {
      razorpayPromise = null;
      resolve(false);
    };
    document.body.appendChild(s);
  });
  return razorpayPromise;
}
