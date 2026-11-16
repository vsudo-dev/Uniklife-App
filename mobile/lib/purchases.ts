/**
 * Buying a member level or a paid course — offline payment, staff confirm.
 *
 * A member asks to buy (a `purchase_requests` row, price snapshotted from the
 * active offer), pays outside the app (UPI, bank, cash, card), and staff mark
 * it paid. Only then is the level granted / the course enrolled. The server
 * owns every rule (migration 0260); this file only calls it.
 *
 * Affiliate attribution is read from the stored `ub-aff` link automatically.
 * The server drops it when the code is the buyer's own.
 *
 * Mirrors frontend/src/lib/purchases.ts — keep the two in step.
 */
import { peekAffiliate, type MemberLevelKey } from "@/lib/affiliates";
import { supabase } from "@/lib/supabase";

export type PurchaseKind = "level" | "course";
/** `awaiting_payment` = an online (web checkout) order not yet confirmed by the gateway. */
export type PurchaseStatus = "pending" | "awaiting_payment" | "paid" | "confirmed" | "failed" | "cancelled" | "rejected" | "refunded";
export type PaymentMethod = "upi" | "bank" | "cash" | "card" | "other";

export type CatalogLevel = { level: MemberLevelKey; offerId: string; priceInr: number; title: string; active: boolean };
export type CatalogCourse = { courseId: string; offerId: string; priceInr: number; title: string };
export type PurchaseCatalog = { levels: CatalogLevel[]; courses: CatalogCourse[] };

export type PurchaseRequest = {
  id: string;
  userId: string;
  kind: PurchaseKind;
  level: MemberLevelKey | null;
  courseId: string | null;
  offerId: string | null;
  priceInr: number;
  affiliateCode: string | null;
  affiliateOfferSlug: string | null;
  status: PurchaseStatus;
  paymentMethod: PaymentMethod | null;
  paymentRef: string | null;
  amountPaidInr: number | null;
  note: string | null;
  createdAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  conversionId: string | null;
};

/** Why request_purchase said no, in words a member can read. */
export const PURCHASE_REASON_TEXT: Record<string, string> = {
  sign_in_required: "Sign in to enrol.",
  bad_kind: "That is not open for enrolment.",
  bad_level: "That level does not exist.",
  bad_course: "That course does not exist.",
  not_for_sale: "This is not on sale right now.",
  already_at_level: "You are already at this level.",
  already_enrolled: "You are already enrolled in this course.",
  not_in_level: "This course is not open to your level.",
  already_pending: "Enrolment pending — it is waiting for payment confirmation.",
};

const num = (v: unknown) => (v == null || v === "" ? 0 : Number(v) || 0);
const strOrNull = (v: unknown) => (v == null || v === "" ? null : String(v));

export function toPurchaseRequest(r: Record<string, unknown>): PurchaseRequest {
  return {
    id: String(r.id ?? ""),
    userId: String(r.user_id ?? ""),
    kind: (r.kind === "course" ? "course" : "level") as PurchaseKind,
    level: (strOrNull(r.level) as MemberLevelKey | null) ?? null,
    courseId: strOrNull(r.course_id),
    offerId: strOrNull(r.offer_id),
    priceInr: num(r.price_inr),
    affiliateCode: strOrNull(r.affiliate_code),
    affiliateOfferSlug: strOrNull(r.affiliate_offer_slug),
    status: (String(r.status ?? "pending") as PurchaseStatus),
    paymentMethod: strOrNull(r.payment_method) as PaymentMethod | null,
    paymentRef: strOrNull(r.payment_ref),
    amountPaidInr: r.amount_paid_inr == null ? null : num(r.amount_paid_inr),
    note: strOrNull(r.note),
    createdAt: String(r.created_at ?? ""),
    decidedBy: strOrNull(r.decided_by),
    decidedAt: strOrNull(r.decided_at),
    conversionId: strOrNull(r.conversion_id),
  };
}

export async function fetchCatalog(): Promise<{ data: PurchaseCatalog; error?: string }> {
  const empty: PurchaseCatalog = { levels: [], courses: [] };
  if (!supabase) return { data: empty, error: "Service unavailable" };
  const { data, error } = await supabase.rpc("purchasable_catalog");
  if (error) return { data: empty, error: error.message };
  const j = (data ?? {}) as { levels?: Record<string, unknown>[]; courses?: Record<string, unknown>[] };
  return {
    data: {
      levels: (j.levels ?? []).map((l) => ({
        level: String(l.level) as MemberLevelKey,
        offerId: String(l.offer_id),
        priceInr: num(l.price_inr),
        title: String(l.title ?? ""),
        active: l.active !== false,
      })),
      courses: (j.courses ?? []).map((c) => ({
        courseId: String(c.course_id),
        offerId: String(c.offer_id),
        priceInr: num(c.price_inr),
        title: String(c.title ?? ""),
      })),
    },
  };
}

export type RequestPurchaseResult = {
  ok: boolean;
  requestId?: string;
  priceInr?: number;
  /** Machine reason (see PURCHASE_REASON_TEXT). `already_pending` comes with ok: true. */
  reason?: string | null;
  error?: string;
};

export async function requestPurchase(input: {
  kind: PurchaseKind;
  level?: MemberLevelKey | null;
  courseId?: string | null;
}): Promise<RequestPurchaseResult> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const aff = peekAffiliate();
  const { data, error } = await supabase.rpc("request_purchase", {
    p_kind: input.kind,
    p_level: input.kind === "level" ? input.level ?? null : null,
    p_course: input.kind === "course" ? input.courseId ?? null : null,
    p_affiliate_code: aff?.code ?? null,
    p_offer_slug: aff?.offer ?? null,
  });
  if (error) return { ok: false, error: error.message };
  const j = (data ?? {}) as { ok?: boolean; request_id?: string; price_inr?: number; reason?: string | null };
  return {
    ok: !!j.ok,
    requestId: j.request_id ?? undefined,
    priceInr: j.price_inr == null ? undefined : num(j.price_inr),
    reason: j.reason ?? null,
    error: j.ok ? undefined : PURCHASE_REASON_TEXT[j.reason ?? ""] ?? "Could not start the enrolment",
  };
}

export async function cancelPurchase(requestId: string): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data, error } = await supabase.rpc("cancel_my_purchase", { p_request: requestId });
  if (error) return { ok: false, error: error.message };
  const j = (data ?? {}) as { ok?: boolean };
  return j.ok ? { ok: true } : { ok: false, error: "Only a pending request can be cancelled" };
}

/** The signed-in member's own requests, newest first (RLS limits to own rows). */
export async function myPurchases(): Promise<{ data: PurchaseRequest[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { data: [] };
  const { data, error } = await supabase
    .from("purchase_requests")
    .select("*")
    .eq("user_id", uid)
    .order("created_at", { ascending: false });
  if (error) return { data: [], error: error.message };
  return { data: (data ?? []).map((r) => toPurchaseRequest(r as Record<string, unknown>)) };
}
