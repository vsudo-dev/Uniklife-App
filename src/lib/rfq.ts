"use client";

/**
 * Requirements (RFQ) & quotations — client API.
 *
 * Lifecycle: post requirement → suppliers send quotations (which land in the
 * buyer's Messages as a quote card) → buyer accepts one (others auto-decline,
 * requirement is awarded) → work starts → completed → buyer rates the service.
 * Product enquiries follow the same shape and surface in the seller's business
 * workspace.
 *
 * Every mutation goes through a SECURITY DEFINER RPC so ownership is enforced
 * on the server — the client never decides who may accept, advance or rate.
 */

import { supabase } from "@/lib/supabase/client";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type RfqStatus = "open" | "closed" | "awarded" | "in_progress" | "completed" | "cancelled";
export type QuoteStatus = "sent" | "accepted" | "countered" | "declined";

export type Rfq = {
  id: string;
  buyerId: string;
  title: string;
  description: string;
  category: string;
  city: string;
  budget: string;
  quantity: string;
  status: RfqStatus;
  quoteCount: number;
  closesAt: string | null;
  awardedQuoteId: string | null;
  awardedAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

export type Quote = {
  id: string;
  rfqId: string | null;
  fromUserId: string | null;
  fromBusinessId: string | null;
  toUserId: string | null;
  ref: string;
  item: string;
  terms: string;
  message: string;
  total: number;
  currency: string;
  leadTime: string;
  status: QuoteStatus;
  conversationId: string | null;
  validUntil: string | null;
  acceptedAt: string | null;
  createdAt: string;
  /**
   * Why the buyer declined, and when.
   *
   * A rejected quote previously ended at status='declined' with no explanation, so
   * a supplier learned nothing and could not price better next time. Set either by
   * the buyer through decline_quote(), or automatically to "Another quotation was
   * accepted" for the losing quotes when one is accepted (migration 0081).
   */
  declineReason: string | null;
  declinedAt: string | null;
};

export type ProductEnquiry = {
  id: string;
  productId: string | null;
  businessId: string;
  fromUserId: string;
  quantity: string;
  message: string;
  status: "new" | "responded" | "quoted" | "closed";
  conversationId: string | null;
  createdAt: string;
};

function mapRfq(r: Record<string, unknown>): Rfq {
  return {
    id: s(r.id),
    buyerId: s(r.buyer_id),
    title: s(r.title),
    description: s(r.description),
    category: s(r.category),
    city: s(r.city),
    budget: s(r.budget),
    quantity: s(r.quantity),
    status: (s(r.status, "open") as RfqStatus) || "open",
    quoteCount: n(r.quote_count),
    closesAt: r.closes_at ? s(r.closes_at) : null,
    awardedQuoteId: r.awarded_quote_id ? s(r.awarded_quote_id) : null,
    awardedAt: r.awarded_at ? s(r.awarded_at) : null,
    completedAt: r.completed_at ? s(r.completed_at) : null,
    createdAt: s(r.created_at),
  };
}

function mapQuote(r: Record<string, unknown>): Quote {
  return {
    id: s(r.id),
    rfqId: r.rfq_id ? s(r.rfq_id) : null,
    fromUserId: r.from_user_id ? s(r.from_user_id) : null,
    fromBusinessId: r.from_business_id ? s(r.from_business_id) : null,
    toUserId: r.to_user_id ? s(r.to_user_id) : null,
    ref: s(r.ref),
    item: s(r.item),
    terms: s(r.terms),
    message: s(r.message),
    total: n(r.total),
    currency: s(r.currency, "INR"),
    leadTime: s(r.lead_time),
    status: (s(r.status, "sent") as QuoteStatus) || "sent",
    conversationId: r.conversation_id ? s(r.conversation_id) : null,
    validUntil: r.valid_until ? s(r.valid_until) : null,
    acceptedAt: r.accepted_at ? s(r.accepted_at) : null,
    declineReason: r.decline_reason ? s(r.decline_reason) : null,
    declinedAt: r.declined_at ? s(r.declined_at) : null,
    createdAt: s(r.created_at),
  };
}

/* ------------------------------- mutations -------------------------------- */

/** Send a quotation on a requirement. Also posts it into the buyer's Messages. */
export async function sendQuote(input: {
  rfqId: string;
  item: string;
  total: number;
  leadTime?: string;
  terms?: string;
  message?: string;
  businessId?: string | null;
  validUntil?: string | null;
}): Promise<{ quoteId?: string; ref?: string; conversationId?: string; error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase.rpc("send_quote", {
    p_rfq_id: input.rfqId,
    p_item: input.item,
    p_total: input.total,
    p_lead_time: input.leadTime ?? "",
    p_terms: input.terms ?? "",
    p_message: input.message ?? "",
    p_business_id: input.businessId ?? null,
    p_valid_until: input.validUntil ?? null,
  });
  if (error) return { error: error.message };
  const r = (data ?? {}) as { quote_id?: string; ref?: string; conversation_id?: string };
  return { quoteId: r.quote_id, ref: r.ref, conversationId: r.conversation_id };
}

/** Buyer accepts a quotation → requirement awarded, other quotes declined. */
export async function acceptQuote(quoteId: string): Promise<{ error?: string; rfqId?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase.rpc("accept_quote", { p_quote_id: quoteId });
  if (error) return { error: error.message };
  return { rfqId: (data as { rfq_id?: string } | null)?.rfq_id };
}

/** Advance the awarded requirement: in_progress → completed (or cancelled). */
export async function setRfqStage(
  rfqId: string,
  status: "in_progress" | "completed" | "cancelled",
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { error } = await supabase.rpc("set_rfq_stage", { p_rfq_id: rfqId, p_status: status });
  return error ? { error: error.message } : {};
}

/**
 * Fields a buyer may change on their own open requirement.
 *
 * Deliberately narrow, and matched by the whitelist inside `update_my_rfq`
 * (migration 0123) — the RLS policy on `rfqs` is FOR ALL, so a plain table
 * update would also let a client rewrite `admin_status`, `quote_count` or
 * `awarded_quote_id`. Everything goes through the function instead.
 */
export type RfqEdit = {
  title?: string;
  description?: string;
  category?: string;
  city?: string;
  budget?: string;
  quantity?: string;
  closesAt?: string | null;
};

/**
 * Edit your own requirement.
 *
 * Refused once the RFQ is awarded: at that point the specification is what a
 * supplier agreed to, and changing it is a renegotiation rather than an edit.
 * The server returns that as a message rather than a silent no-op.
 */
export async function updateMyRfq(
  rfqId: string,
  edit: RfqEdit,
): Promise<{ error?: string; title?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase.rpc("update_my_rfq", {
    p_rfq: rfqId,
    p_title: edit.title ?? null,
    p_description: edit.description ?? null,
    p_category: edit.category ?? null,
    p_city: edit.city ?? null,
    p_budget: edit.budget ?? null,
    p_quantity: edit.quantity ?? null,
    p_closes_at: edit.closesAt ?? null,
  });
  if (error) return { error: error.message };
  const row = (data ?? {}) as { ok?: boolean; error?: string; title?: string };
  if (!row.ok) return { error: row.error || "Could not save changes" };
  return { title: row.title };
}

/**
 * Delete your own requirement.
 *
 * Soft, and it takes the requirement post in the feed with it — every RFQ has
 * one, and removing only the RFQ would leave a card pointing at nothing. The
 * row itself is retained so a supplier who quoted keeps their record of what
 * they quoted on.
 */
export async function deleteMyRfq(
  rfqId: string,
): Promise<{ error?: string; postsRemoved?: number }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase.rpc("delete_my_rfq", { p_rfq: rfqId });
  if (error) return { error: error.message };
  const row = (data ?? {}) as { ok?: boolean; error?: string; posts_removed?: number };
  if (!row.ok) return { error: row.error || "Could not delete" };
  return { postsRemoved: row.posts_removed ?? 0 };
}

/** Buyer rates the supplier after the work is completed (once per requirement). */
export async function submitRfqReview(
  rfqId: string,
  rating: number,
  comment = "",
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { error } = await supabase.rpc("submit_rfq_review", {
    p_rfq_id: rfqId,
    p_rating: rating,
    p_comment: comment,
  });
  return error ? { error: error.message } : {};
}

/** Product "Get quote" → records the enquiry for the seller and opens a thread. */
export async function createProductEnquiry(input: {
  productId: string;
  quantity?: string;
  message?: string;
}): Promise<{ enquiryId?: string; conversationId?: string; error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase.rpc("create_product_enquiry", {
    p_product_id: input.productId,
    p_quantity: input.quantity ?? "",
    p_message: input.message ?? "",
  });
  if (error) return { error: error.message };
  const r = (data ?? {}) as { enquiry_id?: string; conversation_id?: string };
  return { enquiryId: r.enquiry_id, conversationId: r.conversation_id };
}

/** Business-level "Request a quote" (no specific product). */
export async function createBusinessEnquiry(input: {
  businessId: string;
  quantity?: string;
  message?: string;
}): Promise<{ enquiryId?: string; conversationId?: string; error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase.rpc("create_business_enquiry", {
    p_business_id: input.businessId,
    p_quantity: input.quantity ?? "",
    p_message: input.message ?? "",
  });
  if (error) return { error: error.message };
  const r = (data ?? {}) as { enquiry_id?: string; conversation_id?: string };
  return { enquiryId: r.enquiry_id, conversationId: r.conversation_id };
}

/** Real rows are uuids; seeded demo entities aren't — guard RPC calls with this. */
export function isRealId(id?: string | null): boolean {
  return !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

export async function setEnquiryStatus(
  id: string,
  status: ProductEnquiry["status"],
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { error } = await supabase
    .from("product_enquiries")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", id);
  return error ? { error: error.message } : {};
}

/* -------------------------------- loaders --------------------------------- */

/** Quotations received on a requirement (buyer view). */
export async function loadQuotesForRfq(rfqId: string): Promise<Quote[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("quotes")
    .select("*")
    .eq("rfq_id", rfqId)
    .order("created_at", { ascending: true });
  return (data ?? []).map((r) => mapQuote(r as Record<string, unknown>));
}

/** Quotations this user has sent (supplier view). */
export async function loadMyQuotes(userId: string): Promise<Quote[]> {
  if (!supabase || !userId) return [];
  const { data } = await supabase
    .from("quotes")
    .select("*")
    .eq("from_user_id", userId)
    .order("created_at", { ascending: false });
  return (data ?? []).map((r) => mapQuote(r as Record<string, unknown>));
}

export type QuoteWithRfq = Quote & { rfq: Rfq | null };

/**
 * Quotations this user sent, each joined to the requirement it answers — the
 * supplier side of the studio. The supplier is the one who does the work, so
 * this is where Start work / Mark complete belong.
 */
export async function loadMyQuotesWithRfq(userId: string): Promise<QuoteWithRfq[]> {
  if (!supabase || !userId) return [];
  const quotes = await loadMyQuotes(userId);
  const ids = [...new Set(quotes.map((q) => q.rfqId).filter(Boolean))] as string[];
  if (!ids.length) return quotes.map((q) => ({ ...q, rfq: null }));
  const { data } = await supabase.from("rfqs").select("*").in("id", ids);
  const map = new Map<string, Rfq>();
  for (const r of data ?? []) {
    const row = mapRfq(r as Record<string, unknown>);
    map.set(row.id, row);
  }
  return quotes.map((q) => ({ ...q, rfq: q.rfqId ? (map.get(q.rfqId) ?? null) : null }));
}

/** Requirements this user posted (buyer view). */
/**
 * Decline a quotation with a reason (buyer only).
 *
 * Goes through the definer RPC: only the RFQ's buyer may decline, and that fact
 * lives on the rfqs row, so it cannot be expressed as a policy on quotes alone.
 */
export async function declineQuote(
  quoteId: string,
  reason?: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { error } = await supabase.rpc("decline_quote", {
    p_quote_id: quoteId,
    p_reason: reason?.trim() || null,
  });
  return error ? { error: error.message.replace(/^.*?:s*/, "") } : {};
}

export async function loadMyRfqs(userId: string): Promise<Rfq[]> {
  if (!supabase || !userId) return [];
  const { data } = await supabase
    .from("rfqs")
    .select("*")
    .eq("buyer_id", userId)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  return (data ?? []).map((r) => mapRfq(r as Record<string, unknown>));
}

export async function loadRfq(rfqId: string): Promise<Rfq | null> {
  if (!supabase) return null;
  const { data } = await supabase.from("rfqs").select("*").eq("id", rfqId).maybeSingle();
  return data ? mapRfq(data as Record<string, unknown>) : null;
}

/** Enquiries received by a business (workspace Enquiries page). */
export async function loadBusinessEnquiries(businessId: string): Promise<ProductEnquiry[]> {
  if (!supabase || !businessId) return [];
  const { data } = await supabase
    .from("product_enquiries")
    .select("*")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false });
  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      productId: row.product_id ? s(row.product_id) : null,
      businessId: s(row.business_id),
      fromUserId: s(row.from_user_id),
      quantity: s(row.quantity),
      message: s(row.message),
      status: (s(row.status, "new") as ProductEnquiry["status"]) || "new",
      conversationId: row.conversation_id ? s(row.conversation_id) : null,
      createdAt: s(row.created_at),
    };
  });
}

/* --------------------------------- labels --------------------------------- */

export const RFQ_STAGE_LABEL: Record<RfqStatus, string> = {
  open: "Open for quotes",
  awarded: "Awarded",
  in_progress: "Work in progress",
  completed: "Completed",
  closed: "Closed",
  cancelled: "Cancelled",
};

export const RFQ_STAGE_CLS: Record<RfqStatus, string> = {
  open: "bg-market/10 text-market",
  awarded: "bg-brand/10 text-brand",
  in_progress: "bg-warning/10 text-warning",
  completed: "bg-success/10 text-success",
  closed: "bg-card-2 text-ink-3",
  cancelled: "bg-danger/10 text-danger",
};

/* --------------------------- Quotations I sent ---------------------------- */

/** Fields a supplier may revise on their own undecided quotation. */
export type QuoteRevision = {
  item?: string;
  terms?: string;
  total?: number;
  leadTime?: string;
  message?: string;
  validUntil?: string | null;
};

/**
 * Revise a quotation you sent.
 *
 * Allowed only while the buyer has not decided. `p_quote_revise_own` already
 * permitted the update, but it constrains `from_user_id` and `status` and
 * nothing else — a hand-written request could move the quotation onto a
 * different RFQ. Everything goes through the whitelist in `revise_my_quote`
 * (migration 0125).
 */
export async function reviseMyQuote(
  quoteId: string,
  edit: QuoteRevision,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase.rpc("revise_my_quote", {
    p_quote: quoteId,
    p_item: edit.item ?? null,
    p_terms: edit.terms ?? null,
    p_total: typeof edit.total === "number" ? edit.total : null,
    p_lead_time: edit.leadTime ?? null,
    p_message: edit.message ?? null,
    p_valid_until: edit.validUntil ?? null,
  });
  if (error) return { error: error.message };
  const row = (data ?? {}) as { ok?: boolean; error?: string };
  return row.ok ? {} : { error: row.error || "Could not save changes" };
}

/**
 * Withdraw a quotation you sent.
 *
 * Soft, and it decrements the requirement's quote_count — that number is what
 * the buyer decides from, so leaving it would show "3 quotations" over a list
 * of two. Refused once accepted: at that point it is not an offer any more.
 */
export async function withdrawMyQuote(quoteId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase.rpc("withdraw_my_quote", { p_quote: quoteId });
  if (error) return { error: error.message };
  const row = (data ?? {}) as { ok?: boolean; error?: string };
  return row.ok ? {} : { error: row.error || "Could not withdraw" };
}
