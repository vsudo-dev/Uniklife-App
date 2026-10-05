/**
 * Online enrolment from the app — web checkout in the system browser.
 *
 * The app carries NO payment gateway SDK (Play policy). "Enrol" opens
 * `${SITE}/enrol/<offer slug>?ref=<partner code>&return=<app deep link>` with
 * expo-web-browser's auth session; the web page runs Razorpay / Cashfree /
 * Instamojo, then `/enrol/done` polls `enrol-verify` and redirects to the
 * `return` link (`uniklife://enrol-return`). The app then re-checks with
 * `enrol-verify` itself and refreshes level, enrolments and purchases.
 *
 * The server owns every rule (ladder order, price snapshot, special-programme
 * audience). Contract: scratchpad enrol-payments spec, "FIXED CONTRACT".
 */
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { peekAffiliate, type MemberLevelKey } from "@/lib/affiliates";
import { supabase } from "@/lib/supabase";

export const WEB_ORIGIN = (
  process.env.EXPO_PUBLIC_APP_URL ||
  process.env.EXPO_PUBLIC_WEB_URL ||
  process.env.EXPO_PUBLIC_SITE_URL ||
  "https://app.uniklife.com"
).replace(/\/$/, "");

export type EnrolStatus = "confirmed" | "awaiting_payment" | "failed" | "cancelled";
export type EnrolVerify = {
  status: EnrolStatus;
  kind: "membership" | "course" | "event";
  level?: string;
  course_slug?: string;
};

/** The active offer slug for a level or a course (affiliate_offers is readable to members). */
export async function findOfferSlug(input: { level?: MemberLevelKey | string | null; courseId?: string | null }): Promise<string | null> {
  if (!supabase) return null;
  let q = supabase.from("affiliate_offers").select("slug").eq("active", true).gt("price_inr", 0);
  if (input.courseId) q = q.eq("kind", "course").eq("course_id", input.courseId);
  else if (input.level) q = q.eq("kind", "membership").eq("level", input.level);
  else return null;
  const { data } = await q.order("sort_order", { ascending: true }).limit(1);
  const row = (data ?? [])[0] as { slug?: string } | undefined;
  return row?.slug ? String(row.slug) : null;
}

/** Deep link the web success page sends the browser back to. */
export function enrolReturnUrl(params?: Record<string, string>): string {
  return Linking.createURL("/enrol-return", params ? { queryParams: params } : undefined);
}

export function enrolCheckoutUrl(offerSlug: string): string {
  const params = new URLSearchParams();
  const aff = peekAffiliate();
  if (aff?.code) params.set("ref", aff.code);
  params.set("return", enrolReturnUrl());
  return `${WEB_ORIGIN}/enrol/${encodeURIComponent(offerSlug)}?${params.toString()}`;
}

/** Paid event tickets go through the same web flow: /enrol/event/<ticket type id>?qty=n. */
export function eventCheckoutUrl(input: { ticketTypeId: string; qty: number; occurrenceId?: string; eventSlug: string }): string {
  const params = new URLSearchParams();
  params.set("qty", String(Math.max(1, input.qty)));
  if (input.occurrenceId) params.set("occurrence", input.occurrenceId);
  const aff = peekAffiliate();
  if (aff?.code) params.set("ref", aff.code);
  params.set("return", enrolReturnUrl({ kind: "event", event: input.eventSlug }));
  return `${WEB_ORIGIN}/enrol/event/${encodeURIComponent(input.ticketTypeId)}?${params.toString()}`;
}

function queryOf(url: string): Record<string, string> {
  try {
    const q = Linking.parse(url).queryParams ?? {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(q)) if (typeof v === "string") out[k] = v;
    return out;
  } catch {
    return {};
  }
}

/** Pull `request` / `request_id` out of the URL the browser came back with. */
export function requestIdFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = Linking.parse(url);
    const q = parsed.queryParams ?? {};
    const v = q.request ?? q.request_id;
    return typeof v === "string" && v ? v : null;
  } catch {
    return null;
  }
}

/** The caller's newest open online order (fallback when the return link carries no id). */
export async function latestAwaitingRequestId(): Promise<string | null> {
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return null;
  const { data } = await supabase
    .from("purchase_requests")
    .select("id, created_at")
    .eq("user_id", uid)
    .eq("status", "awaiting_payment")
    .order("created_at", { ascending: false })
    .limit(1);
  const row = (data ?? [])[0] as { id?: string } | undefined;
  return row?.id ? String(row.id) : null;
}

export type CheckoutOutcome = { type: "returned"; requestId: string | null; query: Record<string, string> } | { type: "dismissed" } | { type: "error"; error: string };

/**
 * Open web checkout. Resolves when the browser closes: with the return URL's
 * request id if the web redirected back, or "dismissed" when the member
 * closed it (they may still have paid — callers refresh either way).
 */
export async function openEnrolCheckout(offerSlug: string): Promise<CheckoutOutcome> {
  return openWebCheckout(enrolCheckoutUrl(offerSlug));
}

/** Open any web checkout URL; the browser closes itself when the enrol-return deep link fires. */
export async function openWebCheckout(url: string): Promise<CheckoutOutcome> {
  try {
    const res = await WebBrowser.openAuthSessionAsync(url, enrolReturnUrl());
    if (res.type === "success") return { type: "returned", requestId: requestIdFromUrl(res.url), query: queryOf(res.url) };
    return { type: "dismissed" };
  } catch (e) {
    return { type: "error", error: e instanceof Error ? e.message : "Could not open checkout" };
  }
}

export async function verifyEnrolment(requestId: string): Promise<{ data?: EnrolVerify; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  try {
    const { data, error } = await supabase.functions.invoke("enrol-verify", { body: { request_id: requestId } });
    if (error) return { error: error.message };
    const d = (data ?? {}) as Partial<EnrolVerify>;
    if (!d.status) return { error: "No status" };
    return { data: d as EnrolVerify };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not check the enrolment" };
  }
}

/** Poll enrol-verify every 2s until it settles or `timeoutMs` (default 60s) passes. */
export async function pollEnrolment(
  requestId: string,
  opts: { timeoutMs?: number; isAlive?: () => boolean } = {},
): Promise<EnrolVerify | null> {
  const end = Date.now() + (opts.timeoutMs ?? 60_000);
  let last: EnrolVerify | null = null;
  while (Date.now() < end) {
    if (opts.isAlive && !opts.isAlive()) return last;
    const r = await verifyEnrolment(requestId);
    if (r.data) {
      last = r.data;
      if (r.data.status !== "awaiting_payment") return r.data;
    }
    await new Promise((res) => setTimeout(res, 2000));
  }
  return last;
}

/** Words for enrol-checkout error codes. */
export const ENROL_ERROR_TEXT: Record<string, string> = {
  not_next_level: "Levels go in order. Enrol in the next level first.",
  already_owned: "You already have this.",
  not_in_group: "This course is only for members of a special programme.",
  no_gateway: "Online enrolment is not open right now. Try again later.",
  gateway_error: "The payment service did not respond. Try again in a moment.",
  not_found: "This is not open for enrolment right now.",
  unauthenticated: "Sign in to enrol.",
};
