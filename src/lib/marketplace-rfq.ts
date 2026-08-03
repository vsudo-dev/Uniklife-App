import { supabase } from "@/lib/supabase/client";
import type { Rfq, RfqBuyer, RfqStatus } from "@/lib/mock";

type Row = Record<string, unknown>;

const s = (value: unknown, fallback = "") =>
  typeof value === "string" ? value : fallback;
const n = (value: unknown) =>
  typeof value === "number" ? value : Number(value ?? 0) || 0;

const RFQ_STATUSES = new Set<RfqStatus>([
  "open",
  "closed",
  "awarded",
  "in_progress",
  "completed",
  "cancelled",
]);

function mapBuyer(raw: unknown, fallbackId = ""): RfqBuyer | undefined {
  const row = (Array.isArray(raw) ? raw[0] : raw) as Row | null | undefined;
  if (!row || typeof row !== "object") {
    return fallbackId ? { id: fallbackId, name: "Unikbiz member" } : undefined;
  }
  const id = s(row.id) || fallbackId;
  if (!id) return undefined;
  return {
    id,
    name: s(row.name, "Unikbiz member") || "Unikbiz member",
    handle: s(row.handle) || undefined,
    company: s(row.company) || undefined,
    avatarUrl: s(row.avatar_url) || undefined,
    verified: row.verified === true,
  };
}

export function closesLabel(closesAt: unknown): string {
  if (!closesAt) return "Open";
  const closes = new Date(s(closesAt));
  if (Number.isNaN(closes.getTime())) return "Open";
  const diffMs = closes.getTime() - Date.now();
  if (diffMs < 0) return "Closed";
  const days = Math.ceil(diffMs / 86_400_000);
  if (days === 0) return "Closing today";
  if (days === 1) return "1 day left";
  return `${days} days left`;
}

export function daysUntilClose(closesAt?: string | null): number | null {
  if (!closesAt) return null;
  const time = Date.parse(closesAt);
  if (Number.isNaN(time)) return null;
  return Math.ceil((time - Date.now()) / 86_400_000);
}

/**
 * Has the closing date passed?
 *
 * Separate from `status` on purpose. `status` is what the buyer declared —
 * open, awarded, cancelled — while expiry is a fact derived from `closes_at`
 * whenever you ask. Nothing sweeps expired rows to 'closed', so a requirement
 * that shut in March is still `status = 'open'` today, and asking status alone
 * whether it takes quotes gets the wrong answer.
 *
 * A null `closes_at` means the buyer left it open-ended, which stays quotable.
 */
export function isRfqExpired(closesAt?: string | null): boolean {
  if (!closesAt) return false;
  const time = Date.parse(closesAt);
  if (Number.isNaN(time)) return false;
  return time < Date.now();
}

/**
 * The single question the UI should ask before offering a quote button.
 *
 * `send_quote` enforces this server-side too (migration 0129) — that is the
 * rule. This exists so the interface does not invite an action the database
 * will refuse, which is a worse experience than never offering it.
 */
export function canQuoteRfq(rfq: { status: RfqStatus; closesAt?: string | null }): boolean {
  return rfq.status === "open" && !isRfqExpired(rfq.closesAt);
}

/** Human relative time without the leading word "Posted". */
export function postedLabel(iso?: string): string {
  if (!iso) return "";
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  const minutes = Math.max(0, Math.floor((Date.now() - time) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months} month${months === 1 ? "" : "s"} ago`;
  const years = Math.floor(days / 365);
  return `${years} year${years === 1 ? "" : "s"} ago`;
}

function indianAmount(value: string): string | null {
  const number = Number(value.replace(/,/g, ""));
  if (!Number.isFinite(number)) return null;
  return number.toLocaleString("en-IN", { maximumFractionDigits: 2 });
}

/**
 * Normalize numeric RFQ budgets with the Indian grouping system.
 * Textual budgets such as "1–2 lakh" or "Negotiable" stay as the buyer wrote them.
 */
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

export function mapMarketplaceRfqRow(row: Row): Rfq {
  const rawStatus = s(row.status, "open") as RfqStatus;
  const status = RFQ_STATUSES.has(rawStatus) ? rawStatus : "open";
  const closesAt = s(row.closes_at) || null;
  return {
    id: s(row.id),
    title: s(row.title, "Requirement") || "Requirement",
    description: s(row.description),
    category: s(row.category, "General") || "General",
    city: s(row.city),
    budget: s(row.budget) || "—",
    quotes: n(row.quote_count),
    closes: closesLabel(closesAt),
    closesAt,
    quantity: s(row.quantity) || undefined,
    postId: s(row.post_id) || undefined,
    buyer: mapBuyer(row.buyer, s(row.buyer_id)),
    postedAt: s(row.created_at) || undefined,
    status,
  };
}

const RFQ_DETAIL_SELECT =
  "*, buyer:profiles!rfqs_buyer_id_fkey(id, name, handle, company, avatar_url, verified)";

/** Public/owner-readable RFQ detail. RLS is the authority for visibility. */
export async function getMarketplaceRfqById(id: string): Promise<Rfq | null> {
  if (!supabase || !id) return null;
  const joined = await supabase
    .from("rfqs")
    .select(RFQ_DETAIL_SELECT)
    .eq("id", id)
    .maybeSingle();
  if (!joined.error && joined.data) {
    return mapMarketplaceRfqRow(joined.data as Row);
  }

  // Older schemas can lack the named relationship. Keep the RFQ readable and
  // fall back to buyer_id attribution instead of turning a join quirk into a 404.
  const plain = await supabase.from("rfqs").select("*").eq("id", id).maybeSingle();
  return plain.data ? mapMarketplaceRfqRow(plain.data as Row) : null;
}
