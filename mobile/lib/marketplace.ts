/**
 * Marketplace data — products, suppliers, open RFQs (web marketplace parity).
 */
import { supabase } from "@/lib/supabase";
import {
  fetchDirectoryBusinesses,
  type DirectoryBusiness,
} from "@/lib/businesses";
import { closesLabel, mapRfqBuyer, type RfqStatus } from "@/lib/rfq";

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
  description: string;
  category: string;
  city: string;
  budget: string;
  quantity: string;
  quotes: number;
  closes: string;
  status: RfqStatus;
  /** Who asked and when — an RFQ with no attribution is not actionable. */
  buyer?: {
    id: string;
    name: string;
    handle?: string;
    company?: string;
    avatarUrl?: string;
    verified?: boolean;
  };
  postedAt?: string;
  closesAt?: string | null;
};

export type ProductMediaItem = { id: string; kind: string; url: string; label?: string };
export type ProductSpec = { key: string; value: string };

/** Full product for the detail view (web ProductDetail parity). */
export type MarketProductDetail = MarketProduct & {
  description?: string;
  media: ProductMediaItem[];
  imageUrls: string[];
  specs: ProductSpec[];
  sellerLogoUrl?: string;
  sellerVerified?: boolean;
  sellerCategory?: string;
  sellerRating?: number;
  sellerOwnerId?: string;
  businessSlug?: string;
  featured?: boolean;
};

/** Routing key for a product — slug preferred, real id as fallback. */
export function productPath(p: Pick<MarketProduct, "id" | "slug">): string {
  const key = (p.slug || p.id || "").trim();
  return `/product/${encodeURIComponent(key)}`;
}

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
    .is("deleted_at", null)
    .eq("kind", "product")
    .eq("active", true)
    .order("updated_at", { ascending: false })
    .limit(limit);

  // Fallback for pre-migration schemas that lack kind/active.
  if (res.error) {
    res = await supabase
      .from("products")
      .select("*")
      .is("deleted_at", null)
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
      "id, title, description, category, city, budget, quantity, quote_count, closes_at, status, created_at, buyer_id, buyer:profiles!rfqs_buyer_id_fkey(id, name, handle, company, avatar_url, verified)",
    )
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (res.error) {
    res = await supabase.from("rfqs")
      .select("*")
      .is("deleted_at", null).limit(limit);
  }

  const rows = (res.data ?? []) as Record<string, unknown>[];
  return rows
    .map((r) => {
      const status = (s(r.status, "open") || "open") as RfqStatus;
      // Prefer open RFQs first in UI; still include others with label
      return {
        id: s(r.id),
        title: s(r.title) || "Requirement",
        description: s(r.description),
        category: s(r.category) || "General",
        city: s(r.city),
        budget: s(r.budget) || "—",
        quantity: s(r.quantity) || "—",
        quotes: n(r.quote_count),
        closes: closesLabel(r.closes_at),
        closesAt: s(r.closes_at) || null,
        postedAt: s(r.created_at) || undefined,
        buyer: mapRfqBuyer(r.buyer, s(r.buyer_id)),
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

/** Full RFQ by id for the detail screen. RLS decides public/owner visibility. */
export async function fetchRfqDetail(id: string): Promise<MarketRfq | null> {
  if (!supabase || !id) return null;
  let res = await supabase
    .from("rfqs")
    .select(
      "id, title, description, category, city, budget, quantity, quote_count, closes_at, status, created_at, buyer_id, buyer:profiles!rfqs_buyer_id_fkey(id, name, handle, company, avatar_url, verified)",
    )
    .eq("id", id)
    .maybeSingle();
  if (res.error) {
    res = await supabase.from("rfqs").select("*").eq("id", id).maybeSingle();
  }
  if (!res.data) return null;
  const row = res.data as Record<string, unknown>;
  return {
    id: s(row.id),
    title: s(row.title, "Requirement") || "Requirement",
    description: s(row.description),
    category: s(row.category, "General") || "General",
    city: s(row.city),
    budget: s(row.budget) || "—",
    quantity: s(row.quantity) || "—",
    quotes: n(row.quote_count),
    closes: closesLabel(row.closes_at),
    closesAt: s(row.closes_at) || null,
    postedAt: s(row.created_at) || undefined,
    buyer: mapRfqBuyer(row.buyer, s(row.buyer_id)),
    status: (s(row.status, "open") || "open") as RfqStatus,
  };
}

type Row = Record<string, unknown>;

const PRODUCT_DETAIL_SELECT =
  "*, business:businesses(id, name, slug, city, category, logo_url, verified, gst, rating, owner_id)";

async function loadProductMedia(productId: string): Promise<ProductMediaItem[]> {
  if (!supabase || !productId) return [];
  const { data } = await supabase
    .from("product_media")
    .select("id, kind, url, label, position")
    .eq("product_id", productId)
    .order("position", { ascending: true });
  return ((data ?? []) as Row[])
    .map((m) => ({
      id: s(m.id) || `${productId}-${s(m.url).slice(-8)}`,
      kind: s(m.kind, "image") || "image",
      url: s(m.url),
      label: s(m.label) || undefined,
    }))
    .filter((m) => !!m.url);
}

async function loadProductSpecs(productId: string): Promise<ProductSpec[]> {
  if (!supabase || !productId) return [];
  const { data } = await supabase
    .from("product_specs")
    .select("key, value")
    .eq("product_id", productId);
  return ((data ?? []) as Row[])
    .map((r) => ({ key: s(r.key), value: s(r.value) }))
    .filter((r) => r.key && r.value);
}

function moqLabel(raw: unknown): string | undefined {
  const v = s(raw);
  if (!v) return undefined;
  return v.startsWith("MOQ") ? v : `MOQ ${v}`;
}

function mapProductDetail(
  r: Row,
  media: ProductMediaItem[],
  specs: ProductSpec[],
): MarketProductDetail {
  const bizRaw = r.business;
  const biz = (Array.isArray(bizRaw) ? bizRaw[0] : bizRaw) as Row | null | undefined;
  const imageUrls = media
    .filter((m) => m.url && (m.kind === "image" || m.kind === "photo"))
    .map((m) => m.url);
  const cover = s(r.image_url) || s(r.cover_url) || s(r.thumbnail_url);
  if (cover && !imageUrls.includes(cover)) imageUrls.unshift(cover);

  return {
    id: s(r.id),
    title: s(r.title) || s(r.name) || "Product",
    price: formatPrice(r.price),
    unit: s(r.unit) || undefined,
    moq: moqLabel(r.moq),
    seller: s(biz?.name, "Verified seller") || "Verified seller",
    city: s(r.city) || s(biz?.city) || undefined,
    rating: n(r.rating),
    response: s(r.response_time) || undefined,
    imageUrl: imageUrls[0],
    businessId: s(r.business_id) || s(biz?.id) || undefined,
    slug: s(r.slug) || undefined,
    description: s(r.description) || undefined,
    media,
    imageUrls,
    specs,
    sellerLogoUrl: s(biz?.logo_url) || undefined,
    sellerVerified: biz?.verified === true || biz?.gst === true,
    sellerCategory: s(biz?.category) || undefined,
    sellerRating: biz?.rating != null ? n(biz.rating) : undefined,
    sellerOwnerId: s(biz?.owner_id) || undefined,
    businessSlug: s(biz?.slug) || undefined,
    featured: r.featured === true,
  };
}

/** Full product by slug or id (mirrors web getProductBySlug). */
export async function fetchProductDetail(
  key: string,
): Promise<{ product: MarketProductDetail | null; error?: string }> {
  if (!supabase || !key?.trim()) return { product: null, error: "Missing product" };
  const safe = decodeURIComponent(key).trim();
  let row: Row | null = null;

  if (/^[0-9a-f-]{36}$/i.test(safe)) {
    const r = await supabase.from("products")
      .select(PRODUCT_DETAIL_SELECT)
      .is("deleted_at", null).eq("id", safe).maybeSingle();
    if (!r.error && r.data) row = r.data as Row;
  }
  if (!row) {
    const r = await supabase.from("products")
      .select(PRODUCT_DETAIL_SELECT)
      .is("deleted_at", null).eq("slug", safe).maybeSingle();
    if (!r.error && r.data) row = r.data as Row;
  }
  if (!row) {
    const { data } = await supabase
      .from("products")
      .select(PRODUCT_DETAIL_SELECT)
      .is("deleted_at", null)
      .ilike("slug", `${safe}%`)
      .limit(8);
    row =
      ((data ?? []) as Row[]).find((r) => s(r.slug) === safe) ??
      ((data ?? []) as Row[])[0] ??
      null;
  }
  if (!row) {
    const want = safe.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const { data } = await supabase.from("products")
      .select(PRODUCT_DETAIL_SELECT)
      .is("deleted_at", null).limit(80);
    row =
      ((data ?? []) as Row[]).find((r) => {
        const t = s(r.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
        return t === want || s(r.slug).toLowerCase() === want;
      }) ?? null;
  }
  if (!row) return { product: null, error: "Product not found" };

  const id = s(row.id);
  const [media, specs] = await Promise.all([loadProductMedia(id), loadProductSpecs(id)]);
  return { product: mapProductDetail(row, media, specs) };
}

/** Related products — same business first, then recent (never mock). */
export async function fetchRelatedProducts(opts: {
  businessId?: string;
  excludeId: string;
  limit?: number;
}): Promise<MarketProduct[]> {
  if (!supabase) return [];
  const limit = opts.limit ?? 6;
  const SELECT = "id, title, price, unit, moq, city, rating, response_time, business_id, slug, updated_at";
  let rows: Row[] = [];

  if (opts.businessId) {
    const { data } = await supabase
      .from("products")
      .select(SELECT)
      .is("deleted_at", null)
      .eq("business_id", opts.businessId)
      .neq("id", opts.excludeId)
      .order("updated_at", { ascending: false })
      .limit(limit);
    rows = (data ?? []) as Row[];
  }
  if (rows.length < limit) {
    const { data } = await supabase
      .from("products")
      .select(SELECT)
      .is("deleted_at", null)
      .neq("id", opts.excludeId)
      .order("updated_at", { ascending: false })
      .limit(limit * 2);
    const more = ((data ?? []) as Row[]).filter((r) => !rows.some((x) => s(x.id) === s(r.id)));
    rows = [...rows, ...more].slice(0, limit);
  }
  if (!rows.length) return [];

  const bizIds = [...new Set(rows.map((r) => s(r.business_id)).filter(Boolean))];
  const sellerNames = new Map<string, string>();
  if (bizIds.length) {
    const { data: biz } = await supabase.from("businesses").select("id, name").in("id", bizIds);
    for (const b of biz ?? []) sellerNames.set(s((b as Row).id), s((b as Row).name, "Seller"));
  }
  const ids = rows.map((r) => s(r.id)).filter(Boolean);
  const cover = new Map<string, string>();
  if (ids.length) {
    const { data: media } = await supabase
      .from("product_media")
      .select("product_id, url, kind, position")
      .in("product_id", ids)
      .order("position", { ascending: true });
    for (const m of media ?? []) {
      const row = m as Row;
      const pid = s(row.product_id);
      const url = s(row.url);
      const kind = s(row.kind, "image");
      if (!pid || !url || cover.has(pid)) continue;
      if (kind && kind !== "image" && kind !== "photo") continue;
      cover.set(pid, url);
    }
  }

  return rows
    .map((r) => ({
      id: s(r.id),
      title: s(r.title) || s(r.name),
      price: formatPrice(r.price),
      unit: s(r.unit) || undefined,
      moq: moqLabel(r.moq),
      seller: sellerNames.get(s(r.business_id)) || "Seller",
      city: s(r.city) || undefined,
      rating: n(r.rating),
      response: s(r.response_time) || undefined,
      imageUrl: cover.get(s(r.id)) || undefined,
      businessId: s(r.business_id) || undefined,
      slug: s(r.slug) || undefined,
    }))
    .filter((p) => p.title) as MarketProduct[];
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
