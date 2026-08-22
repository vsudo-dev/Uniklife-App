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
  buyer?: {
    id: string;
    name: string;
    handle?: string;
    company?: string;
    avatarUrl?: string;
    verified?: boolean;
  };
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
  /** The business raising it. Requirements are posted from a business workspace. */
  businessId?: string | null;
  title: string;
  description?: string;
  category?: string;
  city?: string;
  budget?: string;
  quantity?: string;
  deadline?: string;
  /* ---- The four-form model (migration 0146). ---- */
  /** Which of the two "I need" forms produced this. */
  kind?: "product" | "service";
  /** now | this_week | this_month | flexible */
  neededWhen?: string | null;
  /** Service requirements only: once | weekly | monthly | yearly */
  frequency?: string | null;
  /** onsite | remote | hybrid — shares products.delivery_mode vocabulary. */
  deliveryMode?: string | null;
  /** Product requirements only: where it ships to. */
  deliverTo?: string | null;
}): Promise<{ rfqId?: string; error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase
    .from("rfqs")
    .insert({
      buyer_id: input.buyerId,
      // buyer_id is the person who tapped the button; a supplier reading the RFQ needs
      // to know which business they would be quoting.
      business_id: input.businessId || null,
      title: input.title.trim() || "New requirement",
      description: input.description?.trim() || "",
      category: input.category?.trim() || "General",
      city: input.city?.trim() || null,
      budget: input.budget?.trim() || null,
      quantity: input.quantity?.trim() || null,
      closes_at: parseClosesAt(input.deadline),
      status: "open",
      kind: input.kind || "product",
      // Nulls rather than empty strings: the CHECK constraints in 0146 accept
      // null for "not asked on this form", and "" would fail them.
      needed_when: input.neededWhen || null,
      frequency: input.frequency || null,
      delivery_mode: input.deliveryMode || null,
      deliver_to: input.deliverTo?.trim() || null,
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
  /** Which business's catalogue. Falls back to the user's first when absent. */
  businessId?: string | null;
  /* ---- Service listings (migration 0055 + work_days from 0146). ---- */
  kind?: "product" | "service";
  /** fixed | hourly | monthly */
  pricingModel?: string | null;
  /** onsite | remote | hybrid */
  deliveryMode?: string | null;
  /** Product listings: local | state | national. */
  serviceArea?: string | null;
  /** Service listings: ISO weekdays, 1=Mon…7=Sun. */
  workDays?: number[];
  /** Already-uploaded photo URLs. Listings live or die on the photo. */
  imageUrls?: string[];
}): Promise<{ productId?: string; error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  /*
    Honour the business chosen in the composer. Picking the first one owned by the
    user silently put the product in the wrong catalogue for anyone running two.

    The lookup no longer filters on owner_id when a business was passed. The
    composer offers every business `canEditBusiness` allows — owner, co_owner,
    admin and manager — so a manager could pick their business, submit, and be
    told "Add a business profile first to list products", because this query only
    matched rows they OWNED. The picker and the write disagreed about who may
    post. RLS on products is the real authority on that, and it sees the caller;
    this query only has to resolve WHICH catalogue. Without an explicit choice it
    still falls back to one the caller owns.
  */
  let bizQuery = supabase.from("businesses").select("id");
  if (input.businessId) bizQuery = bizQuery.eq("id", input.businessId);
  else bizQuery = bizQuery.eq("owner_id", input.userId);
  const { data: biz } = await bizQuery.limit(1).maybeSingle();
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
      icon: input.kind === "service" ? "sparkles" : "box",
      kind: input.kind || "product",
      pricing_model: input.pricingModel || null,
      delivery_mode: input.deliveryMode || null,
      service_area: input.serviceArea || null,
      work_days: input.workDays?.length ? input.workDays : [],
    })
    .select("id")
    .single();
  if (error || !data?.id) return { error: error?.message || "Could not add product" };

  /* Images live in product_media, not on the row. Inserted after the product so a
     media failure leaves a listing with no photo rather than no listing. */
  if (input.imageUrls?.length) {
    await supabase.from("product_media").insert(
      input.imageUrls.map((url, i) => ({
        product_id: data.id,
        kind: "image",
        url,
        position: i,
      })),
    );
  }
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
    verified: row.verified === true,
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

/** Long relative label for detail views; card labels stay intentionally compact. */
export function postedDetailLabel(iso?: string): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const mins = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

function indianAmount(value: string): string | null {
  const amount = Number(value.replace(/,/g, ""));
  if (!Number.isFinite(amount)) return null;
  return amount.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

export function formatIndianBudget(value?: string | null): string {
  const raw = (value || "").trim();
  if (!raw || raw === "—" || raw === "-") return "—";
  const exact = raw.match(/^(?:₹|rs\.?)?\s*([\d,]+(?:\.\d+)?)$/i);
  if (exact) {
    const amount = indianAmount(exact[1]);
    return amount ? `₹${amount}` : raw;
  }
  const range = raw.match(
    /^(?:₹|rs\.?)?\s*([\d,]+(?:\.\d+)?)\s*(?:-|–|—|to)\s*(?:₹|rs\.?)?\s*([\d,]+(?:\.\d+)?)$/i,
  );
  if (range) {
    const low = indianAmount(range[1]);
    const high = indianAmount(range[2]);
    if (low && high) return `₹${low}–₹${high}`;
  }
  return raw;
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
 * Has the closing date passed?
 *
 * Kept separate from `status` deliberately. `status` is what the buyer
 * declared — open, awarded, cancelled — while expiry is a fact derived from
 * closes_at whenever you ask. Nothing sweeps expired rows to 'closed', so a
 * requirement that shut in March is still `status = 'open'` today.
 *
 * A null closes_at means the buyer left it open-ended, which stays quotable.
 */
export function isRfqExpired(closesAt?: string | null): boolean {
  if (!closesAt) return false;
  const t = Date.parse(closesAt);
  if (Number.isNaN(t)) return false;
  return t < Date.now();
}

/**
 * The single question to ask before offering a quote action.
 *
 * `send_quote` enforces this server-side (migration 0129) — that is the actual
 * rule. This exists so the app does not invite an action the database will
 * refuse, which is worse than never offering it.
 */
export function canQuoteRfq(rfq: { status: RfqStatus; closesAt?: string | null }): boolean {
  return rfq.status === "open" && !isRfqExpired(rfq.closesAt);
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

/* ----------------------- my requirements and quotations ---------------------- */

/**
 * Quote loaders for the workspace.
 *
 * Mobile had none of these — there was no RFQ/quotes page at all, so a supplier
 * could send a quote from the feed and then had nowhere to see what happened to it.
 * Mirrors web src/lib/rfq.ts so both platforms read the same shapes.
 */
export type QuoteStatus = "sent" | "accepted" | "countered" | "declined";

export type MyQuote = {
  id: string;
  rfqId: string | null;
  ref: string;
  item: string;
  terms: string;
  total: number;
  leadTime: string;
  status: QuoteStatus;
  createdAt: string;
  acceptedAt: string | null;
  /** Why the buyer declined — the point of the feature for a supplier. */
  declineReason: string | null;
  declinedAt: string | null;
  /** The requirement it answers, so the row is readable on its own. */
  rfq: {
    id: string;
    title: string;
    status: string;
    quoteCount: number;
    closesAt: string | null;
    buyer?: NonNullable<PostRfq["buyer"]>;
    /** Stage timestamps, for the deal roadmap. */
    createdAt: string | null;
    awardedAt: string | null;
    startedAt: string | null;
    completedAt: string | null;
  } | null;
};

export type MyRfq = {
  id: string;
  title: string;
  category: string;
  city: string;
  budget: string;
  quantity: string;
  status: RfqStatus;
  quoteCount: number;
  closesAt: string | null;
  createdAt: string;
  /** Stage timestamps, for the deal roadmap. */
  awardedAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  /**
   * When the FIRST quotation arrived.
   *
   * The roadmap needs a real date for the "quotations received" stage. Using the
   * RFQ's own created_at there put the posted date on it, which rendered two
   * stages with the same timestamp and a nonsense "within the hour" gap between
   * them — precisely the invented date the roadmap is supposed to avoid.
   */
  firstQuoteAt: string | null;
};

function mapMyQuote(r: Record<string, unknown>): MyQuote {
  const rfqRaw = (Array.isArray(r.rfq) ? r.rfq[0] : r.rfq) as Record<string, unknown> | null;
  return {
    id: s(r.id),
    rfqId: r.rfq_id ? s(r.rfq_id) : null,
    ref: s(r.ref),
    item: s(r.item),
    terms: s(r.terms),
    total: n(r.total),
    leadTime: s(r.lead_time),
    status: (s(r.status, "sent") as QuoteStatus) || "sent",
    createdAt: s(r.created_at),
    acceptedAt: r.accepted_at ? s(r.accepted_at) : null,
    declineReason: r.decline_reason ? s(r.decline_reason) : null,
    declinedAt: r.declined_at ? s(r.declined_at) : null,
    rfq: rfqRaw
      ? {
          id: s(rfqRaw.id),
          title: s(rfqRaw.title, "Requirement"),
          status: s(rfqRaw.status, "open"),
          quoteCount: n(rfqRaw.quote_count),
          closesAt: s(rfqRaw.closes_at) || null,
          buyer: mapRfqBuyer(rfqRaw.buyer, s(rfqRaw.buyer_id)),
          createdAt: s(rfqRaw.created_at) || null,
          awardedAt: s(rfqRaw.awarded_at) || null,
          startedAt: s(rfqRaw.started_at) || null,
          completedAt: s(rfqRaw.completed_at) || null,
        }
      : null,
  };
}

/** Quotations I sent, newest first, with the requirement they answer. */
export async function loadMyQuotes(userId: string): Promise<MyQuote[]> {
  if (!supabase || !userId) return [];
  const { data, error } = await supabase
    .from("quotes")
    .select(
      "*, rfq:rfqs(id, title, status, quote_count, closes_at, created_at, awarded_at, started_at, completed_at, buyer_id, buyer:profiles!rfqs_buyer_id_fkey(id, name, handle, company, avatar_url))",
    )
    .eq("from_user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    // Retry without the join so a FK-alias quirk does not empty the page.
    const { data: plain } = await supabase
      .from("quotes")
      .select("*")
      .eq("from_user_id", userId)
      .order("created_at", { ascending: false });
    return (plain ?? []).map((r) => mapMyQuote(r as Record<string, unknown>));
  }
  return (data ?? []).map((r) => mapMyQuote(r as Record<string, unknown>));
}

/**
 * Earliest created_at among a requirement's quotations.
 *
 * Null when there are none, or when the rows are not readable — in which case the
 * roadmap shows the stage as pending rather than guessing.
 */
function earliestQuoteAt(raw: unknown): string | null {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const times = raw
    .map((q) => s((q as Record<string, unknown>).created_at))
    .filter(Boolean)
    .map((iso) => Date.parse(iso))
    .filter((t) => !Number.isNaN(t));
  if (!times.length) return null;
  return new Date(Math.min(...times)).toISOString();
}

/** Requirements I posted, newest first. */
export async function loadMyRfqs(userId: string): Promise<MyRfq[]> {
  if (!supabase || !userId) return [];
  const { data } = await supabase
    .from("rfqs")
    .select(
      "id, title, category, city, budget, quantity, status, quote_count, closes_at, created_at, awarded_at, started_at, completed_at, quotes(created_at)",
    )
    .is("deleted_at", null)
    .eq("buyer_id", userId)
    .order("created_at", { ascending: false });
  return (data ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    return {
      id: s(r.id),
      title: s(r.title, "Requirement"),
      category: s(r.category) || "General",
      city: s(r.city),
      budget: s(r.budget) || "—",
      quantity: s(r.quantity) || "—",
      status: (s(r.status, "open") as RfqStatus) || "open",
      quoteCount: n(r.quote_count),
      closesAt: s(r.closes_at) || null,
      createdAt: s(r.created_at),
      awardedAt: s(r.awarded_at) || null,
      startedAt: s(r.started_at) || null,
      completedAt: s(r.completed_at) || null,
      firstQuoteAt: earliestQuoteAt(r.quotes),
    };
  });
}

/**
 * Fields a buyer may change on their own open requirement.
 *
 * Deliberately narrow, matching the whitelist inside `update_my_rfq`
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
 * Refused once awarded: at that point the specification is what a supplier
 * agreed to, and changing it is a renegotiation rather than an edit.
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
 * row is retained so a supplier who quoted keeps their record of it.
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

/**
 * Decline a quotation with a reason (buyer only).
 *
 * Through the definer RPC: only the RFQ's buyer may decline, and that fact lives on
 * the rfqs row, so it cannot be a policy on quotes alone.
 */
export async function declineQuote(
  quoteId: string,
  reason?: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  const { error } = await supabase.rpc("decline_quote", {
    p_quote_id: quoteId,
    p_reason: reason?.trim() || null,
  });
  return error ? { error: error.message.replace(/^.*?:\s*/, "") } : {};
}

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
 * Allowed only while the buyer has not decided. Routed through the whitelist
 * in `revise_my_quote` (migration 0125) rather than a table update: the RLS
 * policy constrains from_user_id and status and nothing else, so a raw update
 * could move the quotation onto a different requirement.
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
 * the buyer decides from. Refused once accepted.
 */
export async function withdrawMyQuote(quoteId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Marketplace offline" };
  const { data, error } = await supabase.rpc("withdraw_my_quote", { p_quote: quoteId });
  if (error) return { error: error.message };
  const row = (data ?? {}) as { ok?: boolean; error?: string };
  return row.ok ? {} : { error: row.error || "Could not withdraw" };
}
