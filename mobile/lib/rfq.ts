/**
 * RFQ + product enquiry APIs — web `src/lib/rfq.ts` parity for React Native.
 */
import { supabase } from "@/lib/supabase";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type RfqStatus = "open" | "closed" | "awarded" | "in_progress" | "completed" | "cancelled";

/**
 * How long an RFQ accepts quotes.
 *
 * The composer used a free-text "Closes" field whose value was regex-parsed for
 * /(d+)s*day/ and silently defaulted to +7 days on anything it did not match —
 * so "next Friday" became seven days with no indication. The values here are the
 * strings parseClosesAt already understands, so the parser is unchanged; the input
 * is simply no longer ambiguous.
 */
export const RFQ_EXPIRY_PRESETS: { value: string; label: string; days: number }[] = [
  { value: "7 days", label: "7 days", days: 7 },
  { value: "14 days", label: "14 days", days: 14 },
  { value: "30 days", label: "30 days", days: 30 },
];

/** Default when the buyer never touches the control — matches parseClosesAt. */
export const RFQ_EXPIRY_DEFAULT = "7 days";

/**
 * The actual date a choice resolves to, shown under the chips.
 *
 * "14 days" is easy to pick and hard to picture; the resolved date removes the
 * arithmetic and makes an accidental choice obvious before posting.
 */
export function rfqCloseHint(deadline?: string): string {
  const preset = RFQ_EXPIRY_PRESETS.find((p) => p.value === deadline);
  const days = preset?.days ?? 7;
  const d = new Date();
  d.setDate(d.getDate() + days);
  const when = d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `Closes ${when}${preset ? "" : " (default)"}`;
}

export type PostRfq = {
  rfqId: string;
  qty: string;
  budget: string;
  city: string;
  /** quote_count — how many suppliers have already responded. */
  responses: number;
  category?: string;
  closes?: string;
  status?: RfqStatus;
  /**
   * Who asked, and when.
   *
   * An RFQ card showed quantity, budget, city and a closing label but never the
   * buyer or the post time, so a supplier could not tell whose requirement it was
   * or whether it was still fresh without opening it.
   */
  buyer?: { id: string; name: string; handle?: string; company?: string; avatarUrl?: string };
  postedAt?: string;
  /** ISO closes_at, so the UI can compute urgency instead of parsing a label. */
  closesAt?: string | null;
};

export type PostProduct = {
  productId?: string;
  title: string;
  price: string;
  unit?: string;
  moq?: string;
  city?: string;
};

export function isRealId(id?: string | null): boolean {
  return !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}

/** Parse "7 days" / "14 days left" / ISO into closes_at. Default +7d. */
export function parseClosesAt(deadline?: string): string {
  const raw = (deadline || "").trim();
  const m = raw.match(/(\d+)\s*day/i);
  if (m) {
    const d = new Date();
    d.setDate(d.getDate() + Math.max(1, Number(m[1]) || 7));
    return d.toISOString();
  }
  const t = Date.parse(raw);
  if (!Number.isNaN(t)) return new Date(t).toISOString();
  const d = new Date();
  d.setDate(d.getDate() + 7);
  return d.toISOString();
}

export function closesLabel(closesAt: unknown): string {
  if (!closesAt) return "Open";
  const closes = new Date(s(closesAt));
  if (Number.isNaN(closes.getTime())) return "Open";
  const diffMs = closes.getTime() - Date.now();
  // A past deadline is Closed — clamping to 0 showed "Closing today" forever.
  if (diffMs < 0) return "Closed";
  const days = Math.ceil(diffMs / 86400000);
  if (days === 0) return "Closing today";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

/** Create RFQ row + return id (web persist post to cloud). */
export async function createRfqRow(input: {
  buyerId: string;
  title: string;
  category?: string;
  city?: string;
  budget?: string;
  quantity?: string;
  deadline?: string;
}): Promise<{ rfqId?: string; error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase
    .from("rfqs")
    .insert({
      buyer_id: input.buyerId,
      title: input.title.trim() || "New requirement",
      category: input.category?.trim() || "General",
      city: input.city?.trim() || null,
      budget: input.budget?.trim() || null,
      quantity: input.quantity?.trim() || null,
      closes_at: parseClosesAt(input.deadline),
      status: "open",
    })
    .select("id")
    .single();
  if (error || !data?.id) return { error: error?.message || "Could not save requirement" };
  return { rfqId: String(data.id) };
}

/** Send quotation via SECURITY DEFINER RPC (lands in buyer's Messages). */
export async function sendQuote(input: {
  rfqId: string;
  item: string;
  total: number;
  leadTime?: string;
  terms?: string;
  message?: string;
  businessId?: string | null;
}): Promise<{ quoteId?: string; ref?: string; conversationId?: string; error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  if (!isRealId(input.rfqId)) {
    return { error: "This requirement is not linked to the marketplace yet" };
  }
  const { data, error } = await supabase.rpc("send_quote", {
    p_rfq_id: input.rfqId,
    p_item: input.item,
    p_total: input.total,
    p_lead_time: input.leadTime ?? "",
    p_terms: input.terms ?? "",
    p_message: input.message ?? "",
    p_business_id: input.businessId ?? null,
    p_valid_until: null,
  });
  if (error) return { error: error.message };
  const r = (data ?? {}) as { quote_id?: string; ref?: string; conversation_id?: string };
  return { quoteId: r.quote_id, ref: r.ref, conversationId: r.conversation_id };
}

/** Product "Get quote" enquiry. */
export async function createProductEnquiry(input: {
  productId: string;
  quantity?: string;
  message?: string;
}): Promise<{ enquiryId?: string; conversationId?: string; error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  if (!isRealId(input.productId)) {
    return { error: "Product is not published to the marketplace yet" };
  }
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
  if (!isRealId(input.businessId)) {
    return { error: "Business is not published yet" };
  }
  const { data, error } = await supabase.rpc("create_business_enquiry", {
    p_business_id: input.businessId,
    p_quantity: input.quantity ?? "",
    p_message: input.message ?? "",
  });
  if (error) return { error: error.message };
  const r = (data ?? {}) as { enquiry_id?: string; conversation_id?: string };
  return { enquiryId: r.enquiry_id, conversationId: r.conversation_id };
}

/** Create catalogue product for the signed-in user's business (web persistProduct). */
export async function createCatalogueProduct(input: {
  userId: string;
  title: string;
  price: string;
  unit?: string;
  moq?: string;
  city?: string;
}): Promise<{ productId?: string; error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data: biz } = await supabase
    .from("businesses")
    .select("id")
    .eq("owner_id", input.userId)
    .limit(1)
    .maybeSingle();
  if (!biz?.id) {
    return {
      error: "Add a business profile first to list products in the marketplace",
    };
  }
  const title = input.title.trim() || "New product";
  const priceNum = Number((input.price || "").replace(/[^0-9.]/g, "")) || 0;
  const slugBase = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);
  const slug = `${slugBase || "product"}-${input.userId.slice(0, 6)}`;
  const { data, error } = await supabase
    .from("products")
    .insert({
      business_id: biz.id,
      title,
      slug,
      price: priceNum,
      unit: input.unit?.trim() || null,
      moq: input.moq?.trim() || null,
      city: input.city?.trim() || null,
      icon: "box",
    })
    .select("id")
    .single();
  if (error || !data?.id) return { error: error?.message || "Could not add product" };
  return { productId: String(data.id) };
}

/** Map rfqs row → PostRfq attachment. */
export function mapRfqRow(r: Record<string, unknown>): PostRfq {
  return {
    rfqId: s(r.id),
    qty: s(r.quantity) || "—",
    budget: s(r.budget) || "—",
    city: s(r.city),
    responses: n(r.quote_count),
    category: s(r.category) || undefined,
    closes: closesLabel(r.closes_at),
    closesAt: s(r.closes_at) || null,
    postedAt: s(r.created_at) || undefined,
    buyer: mapRfqBuyer(r.buyer, s(r.buyer_id)),
    status: (s(r.status, "open") as RfqStatus) || "open",
  };
}

/**
 * The buyer behind a requirement.
 *
 * Falls back to the bare id when the profile join is unavailable, so the card can
 * still say "a member" and link somewhere rather than showing an anonymous
 * requirement.
 */
export function mapRfqBuyer(
  raw: unknown,
  fallbackId = "",
): NonNullable<PostRfq["buyer"]> | undefined {
  const row = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown> | null;
  if (!row || typeof row !== "object") {
    return fallbackId ? { id: fallbackId, name: "Unikbiz member" } : undefined;
  }
  const id = s(row.id) || fallbackId;
  if (!id) return undefined;
  return {
    id,
    name: s(row.name, "Unikbiz member"),
    handle: s(row.handle) || undefined,
    company: s(row.company) || undefined,
    avatarUrl: s(row.avatar_url) || undefined,
  };
}

/** Relative "posted" label — same vocabulary as the feed. */
export function postedLabel(iso?: string): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const mins = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return mins + "m ago";
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + "h ago";
  const days = Math.floor(hrs / 24);
  if (days < 7) return days + "d ago";
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/**
 * Days until an RFQ closes, for urgency.
 *
 * Negative means it has already expired, which the UI must say plainly rather than
 * continuing to invite quotes on a dead requirement.
 */
export function daysUntilClose(closesAt?: string | null): number | null {
  if (!closesAt) return null;
  const t = Date.parse(closesAt);
  if (Number.isNaN(t)) return null;
  return Math.ceil((t - Date.now()) / 86400000);
}

/**
 * Parse legacy requirement posts that only embedded fields in body text
 * (mobile used to publish Category/Qty/Budget without rfqs row).
 */
export function parseRfqFromText(text: string): Partial<PostRfq> | null {
  const body = text || "";
  const qty =
    body.match(/(?:Qty|Quantity)\s*:\s*([^·\n]+)/i)?.[1]?.trim() ||
    body.match(/Qty:\s*([^·\n]+)/i)?.[1]?.trim();
  const budget = body.match(/Budget\s*:\s*([^·\n]+)/i)?.[1]?.trim();
  const city =
    body.match(/(?:Deliver to|City)\s*:\s*([^·\n]+)/i)?.[1]?.trim() ||
    body.match(/City\s*:\s*([^·\n]+)/i)?.[1]?.trim();
  const category = body.match(/Category\s*:\s*([^·\n]+)/i)?.[1]?.trim();
  const closes = body.match(/(?:Closes|Deadline)\s*:\s*([^·\n]+)/i)?.[1]?.trim();
  if (!qty && !budget && !city && !category) return null;
  return {
    qty: qty || "—",
    budget: budget || "—",
    city: city || "",
    category,
    closes: closes || "Open",
    responses: 0,
  };
}

/** Detect product-shaped update posts created by mobile composer. */
export function parseProductFromText(text: string): PostProduct | null {
  const productId = text.match(/#product:([0-9a-f-]{36})/i)?.[1];
  const clean = (text || "").replace(/\n*#product:[0-9a-f-]{36}/gi, "").trim();
  const lines = clean
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 1) return null;
  const title = lines[0];
  const priceLine = lines.find((l) => /₹|rs\.?\s*\d|price/i.test(l));
  if (!priceLine && !/₹/.test(clean) && !productId) return null;
  const priceMatch = (priceLine || clean).match(/₹\s*[\d,]+(?:\.\d+)?/);
  const unitMatch = (priceLine || "").match(/\/\s*([^\n·]+)/);
  const moqMatch = clean.match(/MOQ\s*:\s*([^\n]+)/i);
  if (!priceMatch && !moqMatch && !productId) return null;
  return {
    productId,
    title,
    price: priceMatch ? priceMatch[0] : priceLine || "—",
    unit: unitMatch?.[1]?.trim(),
    moq: moqMatch?.[1]?.trim(),
  };
}
