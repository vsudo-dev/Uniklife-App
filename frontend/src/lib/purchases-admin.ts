/**
 * Staff side of offline sales (migration 0260).
 *
 * Every write goes through a SECURITY DEFINER RPC that checks the permission
 * itself: finance.write for confirm / record / reject / refund, users.write for
 * a free level grant. Offer pricing is saved straight to `affiliate_offers`,
 * whose RLS already requires finance.write.
 */
import type { CommissionKind, MemberLevelKey } from "@/lib/affiliates";
import { toPurchaseRequest, type PaymentMethod, type PurchaseKind, type PurchaseRequest, type PurchaseStatus } from "@/lib/purchases";
import { supabase } from "@/lib/supabase/client";

type Json = Record<string, unknown>;
export type AdminResult = { ok: boolean; error?: string; data?: Json };

export type AdminPurchaseRow = PurchaseRequest & {
  buyerName: string | null;
  buyerHandle: string | null;
  courseTitle: string | null;
};

async function call(fn: string, args: Json): Promise<AdminResult> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { ok: false, error: error.message };
  const j = (data ?? {}) as Json;
  if (j.ok === false) return { ok: false, error: String(j.reason ?? j.error ?? "Refused"), data: j };
  return { ok: true, data: j };
}

export async function listPurchaseRequests(filter: {
  status?: PurchaseStatus | "all";
  kind?: PurchaseKind;
  userId?: string;
  limit?: number;
} = {}): Promise<{ data: AdminPurchaseRow[]; error?: string }> {
  if (!supabase) return { data: [], error: "Service unavailable" };
  let q = supabase
    .from("purchase_requests")
    .select("*, buyer:user_id(name, handle), course:course_id(title)")
    .order("created_at", { ascending: false })
    .limit(filter.limit ?? 200);
  if (filter.status && filter.status !== "all") q = q.eq("status", filter.status);
  if (filter.kind) q = q.eq("kind", filter.kind);
  if (filter.userId) q = q.eq("user_id", filter.userId);
  const { data, error } = await q;
  if (error) return { data: [], error: error.message };
  return {
    data: (data ?? []).map((r) => {
      const row = r as Json;
      const buyer = row.buyer as { name?: string; handle?: string } | null;
      const course = row.course as { title?: string } | null;
      return {
        ...toPurchaseRequest(row),
        buyerName: buyer?.name ?? null,
        buyerHandle: buyer?.handle ?? null,
        courseTitle: course?.title ?? null,
      };
    }),
  };
}

/** Mark a pending request paid: grants the level / course and books any commission. */
type ConfirmOpts = { amountInr?: number | null; method?: PaymentMethod | null; ref?: string | null };
export function confirmPurchase(requestId: string, opts?: ConfirmOpts): Promise<AdminResult>;
export function confirmPurchase(input: ConfirmOpts & { requestId: string }): Promise<AdminResult>;
export function confirmPurchase(a: string | (ConfirmOpts & { requestId: string }), b?: ConfirmOpts): Promise<AdminResult> {
  const input = typeof a === "string" ? { ...(b ?? {}), requestId: a } : a;
  return call("staff_confirm_purchase", {
    p_request: input.requestId,
    p_amount_inr: input.amountInr ?? null,
    p_method: input.method ?? null,
    p_ref: input.ref ?? null,
  });
}

/** Walk-in / cash sale: create and confirm in one step. */
export function recordSale(input: {
  userId: string;
  kind: PurchaseKind;
  level?: MemberLevelKey | null;
  courseId?: string | null;
  amountInr?: number | null;
  method?: PaymentMethod | null;
  ref?: string | null;
  affiliateCode?: string | null;
}): Promise<AdminResult> {
  return call("staff_record_sale", {
    p_user: input.userId,
    p_kind: input.kind,
    p_level: input.kind === "level" ? input.level ?? null : null,
    p_course: input.kind === "course" ? input.courseId ?? null : null,
    p_amount_inr: input.amountInr ?? null,
    p_method: input.method ?? null,
    p_ref: input.ref ?? null,
    p_affiliate_code: input.affiliateCode ?? null,
  });
}

export function rejectPurchase(requestId: string, reason?: string): Promise<AdminResult> {
  return call("staff_reject_purchase", { p_request: requestId, p_reason: reason ?? null });
}

/** Reverses the commission (unless already paid out). Does NOT revoke the level or course. */
export function refundPurchase(requestId: string, reason?: string): Promise<AdminResult> {
  return call("staff_refund_purchase", { p_request: requestId, p_reason: reason ?? null });
}

/** Free staff level change under the level lock (users.write). */
export function grantLevel(userId: string, level: MemberLevelKey, reason?: string): Promise<AdminResult> {
  return call("staff_grant_level", { p_user: userId, p_level: level, p_reason: reason ?? null });
}

export type SellableOfferTerms = {
  price_inr: number;
  commission_kind: CommissionKind;
  commission_value: number;
  max_commission_inr?: number | null;
  hold_days?: number;
  active?: boolean;
  title?: string;
};

async function saveSellable(
  match: { kind: "membership"; level: MemberLevelKey } | { kind: "course"; course_id: string },
  slug: string,
  defaultTitle: string,
  t: SellableOfferTerms,
): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  if (!(t.price_inr > 0)) return { ok: false, error: "Enter a price above zero" };
  if (t.commission_kind === "percent" && t.commission_value > 50) {
    return { ok: false, error: "A percentage over 50 is almost always a misplaced decimal point" };
  }
  const row = {
    kind: match.kind,
    level: match.kind === "membership" ? match.level : null,
    course_id: match.kind === "course" ? match.course_id : null,
    price_inr: t.price_inr,
    commission_kind: t.commission_kind,
    commission_value: t.commission_value,
    max_commission_inr: t.max_commission_inr ?? null,
    hold_days: t.hold_days ?? 30,
    recurring_months: 0,
    active: t.active !== false,
    updated_at: new Date().toISOString(),
  };

  // Update the existing offer for this item (active first), else create one.
  let q = supabase.from("affiliate_offers").select("id").eq("kind", match.kind);
  q = match.kind === "membership" ? q.eq("level", match.level) : q.eq("course_id", match.course_id);
  const { data: found, error: findErr } = await q.order("active", { ascending: false }).limit(1);
  if (findErr) return { ok: false, error: findErr.message };
  const existing = (found ?? [])[0] as { id?: string } | undefined;

  if (existing?.id) {
    const { error } = await supabase
      .from("affiliate_offers")
      .update(t.title ? { ...row, title: t.title } : row)
      .eq("id", existing.id);
    return error ? { ok: false, error: error.message } : { ok: true, id: existing.id };
  }
  const { data, error } = await supabase
    .from("affiliate_offers")
    .insert({ ...row, slug, title: t.title || defaultTitle, requires_application: true })
    .select("id")
    .single();
  if (error) return { ok: false, error: error.message };
  return { ok: true, id: String((data as Json)?.id ?? "") };
}

export function saveLevelOffer(input: SellableOfferTerms & { level: MemberLevelKey }) {
  return saveSellable(
    { kind: "membership", level: input.level },
    `level-${input.level}`,
    `${input.level.toUpperCase()} membership`,
    input,
  );
}

/**
 * A course's price lives in ONE place as far as members are concerned.
 *
 * The paid-course gate (0260) and the "Buy course · ₹X" button read
 * courses.price / is_free; the sale is charged at the offer's price_inr. Two
 * numbers that can drift is a member charged something other than the price
 * on the button, so saving here writes both. A price of 0 means "make this
 * course free again": the course becomes free and its offer is switched off —
 * the one way back that the offer alone could not express.
 */
export async function saveCourseOffer(
  input: SellableOfferTerms & { course_id: string },
): Promise<{ ok: boolean; id?: string; error?: string }> {
  if (!supabase) return { ok: false, error: "Service unavailable" };
  const price = Number(input.price_inr) || 0;

  if (price <= 0) {
    const { error: cErr } = await supabase
      .from("courses")
      .update({ price: 0, is_free: true })
      .eq("id", input.course_id);
    if (cErr) return { ok: false, error: cErr.message };
    await supabase
      .from("affiliate_offers")
      .update({ active: false, updated_at: new Date().toISOString() })
      .eq("kind", "course")
      .eq("course_id", input.course_id);
    return { ok: true };
  }

  const res = await saveSellable(
    { kind: "course", course_id: input.course_id },
    `course-${input.course_id.slice(0, 8)}`,
    "Course",
    input,
  );
  if (!res.ok) return res;
  const { error: cErr } = await supabase
    .from("courses")
    .update({ price, is_free: false })
    .eq("id", input.course_id);
  return cErr ? { ok: false, id: res.id, error: `Offer saved, but the course price was not: ${cErr.message}` } : res;
}
