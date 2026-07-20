/**
 * Marketplace data — products, suppliers, open RFQs (web marketplace parity).
 */
import { supabase } from "@/lib/supabase";
import {
  fetchDirectoryBusinesses,
  type DirectoryBusiness,
} from "@/lib/businesses";
import { closesLabel } from "@/lib/rfq";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

export type MarketProduct = {
  id: string;
  title: string;
  price: string;
  unit?: string;
  moq?: string;
  seller: string;
  city?: string;
  rating: number;
  response?: string;
  imageUrl?: string;
  businessId?: string;
  slug?: string;
};

export type MarketRfq = {
  id: string;
  title: string;
  category: string;
  city: string;
  budget: string;
  quantity: string;
  quotes: number;
  closes: string;
  status: string;
};

function formatPrice(raw: unknown): string {
  const price = n(raw);
  if (price > 0) return `₹${price.toLocaleString("en-IN")}`;
  const str = s(raw);
  if (str && /₹|rs/i.test(str)) return str;
  if (str && Number(str) > 0) return `₹${Number(str).toLocaleString("en-IN")}`;
  return "On quote";
}

export async function fetchMarketplaceProducts(limit = 60): Promise<MarketProduct[]> {
  if (!supabase) return [];

  // Only real columns — products has no name/image_url/cover_url (uses title/icon).
  // Marketplace shows active *products*, not services or hidden listings.
  let res = await supabase
    .from("products")
    .select(
      "id, title, price, unit, moq, city, rating, response_time, business_id, slug, updated_at, created_at",
    )
    .eq("kind", "product")
    .eq("active", true)
    .order("updated_at", { ascending: false })
    .limit(limit);

  // Fallback for pre-migration schemas that lack kind/active.
  if (res.error) {
    res = await supabase
      .from("products")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
  }

  const rows = (res.data ?? []) as Record<string, unknown>[];
  if (!rows.length) return [];

  const ids = rows.map((r) => s(r.id)).filter(Boolean);
  const bizIds = [
    ...new Set(rows.map((r) => s(r.business_id)).filter(Boolean)),
  ];
  const sellerNames = new Map<string, string>();
  const coverByProduct = new Map<string, string>();

  if (bizIds.length) {
    const { data: biz } = await supabase
      .from("businesses")
      .select("id, name")
      .in("id", bizIds);
    for (const b of biz ?? []) {
      const row = b as Record<string, unknown>;
      sellerNames.set(s(row.id), s(row.name, "Seller"));
    }
  }

  // Real product photos — never invent mock media
  if (ids.length) {
    const { data: media } = await supabase
      .from("product_media")
      .select("product_id, url, kind, position")
      .in("product_id", ids)
      .order("position", { ascending: true });
    for (const m of media ?? []) {
      const row = m as Record<string, unknown>;
      const pid = s(row.product_id);
      const url = s(row.url);
      const kind = s(row.kind, "image");
      if (!pid || !url || coverByProduct.has(pid)) continue;
      if (kind && kind !== "image" && kind !== "photo") continue;
      coverByProduct.set(pid, url);
    }
  }

  return rows
    .map((r) => {
      const bid = s(r.business_id);
      const id = s(r.id);
      const title = s(r.title) || s(r.name);
      if (!title) return null;
      return {
        id,
        title,
        price: formatPrice(r.price),
        unit: s(r.unit) || undefined,
        moq: s(r.moq) ? (s(r.moq).startsWith("MOQ") ? s(r.moq) : `MOQ ${s(r.moq)}`) : undefined,
        seller: sellerNames.get(bid) || s(r.seller) || s(r.seller_name) || "Seller",
        city: s(r.city) || undefined,
        rating: n(r.rating),
        response: s(r.response_time) || undefined,
        imageUrl: coverByProduct.get(id) || undefined,
        businessId: bid || undefined,
        slug: s(r.slug) || undefined,
      } satisfies MarketProduct;
    })
    .filter(Boolean) as MarketProduct[];
}

export async function fetchMarketplaceSuppliers(): Promise<DirectoryBusiness[]> {
  return fetchDirectoryBusinesses();
}

export async function fetchMarketplaceRfqs(limit = 40): Promise<MarketRfq[]> {
  if (!supabase) return [];

  let res = await supabase
    .from("rfqs")
    .select(
      "id, title, category, city, budget, quantity, quote_count, closes_at, status, created_at",
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  if (res.error) {
    res = await supabase.from("rfqs").select("*").limit(limit);
  }

  const rows = (res.data ?? []) as Record<string, unknown>[];
  return rows
    .map((r) => {
      const status = s(r.status, "open") || "open";
      // Prefer open RFQs first in UI; still include others with label
      return {
        id: s(r.id),
        title: s(r.title) || "Requirement",
        category: s(r.category) || "General",
        city: s(r.city),
        budget: s(r.budget) || "—",
        quantity: s(r.quantity) || "—",
        quotes: n(r.quote_count),
        closes: closesLabel(r.closes_at),
        status,
      } satisfies MarketRfq;
    })
    .filter((r) => r.id)
    .sort((a, b) => {
      // Open first
      const ao = a.status === "open" ? 1 : 0;
      const bo = b.status === "open" ? 1 : 0;
      return bo - ao;
    });
}

export type MarketBundle = {
  products: MarketProduct[];
  suppliers: DirectoryBusiness[];
  rfqs: MarketRfq[];
};

export async function fetchMarketplaceBundle(): Promise<MarketBundle> {
  const [products, suppliers, rfqs] = await Promise.all([
    fetchMarketplaceProducts(),
    fetchMarketplaceSuppliers(),
    fetchMarketplaceRfqs(),
  ]);
  return { products, suppliers, rfqs };
}
