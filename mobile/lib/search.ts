/* ---------------------------------------------------------------------------
   Universal live search — native mirror of the web src/lib/search.ts.

   Queries Supabase for everything the signed-in user can see under RLS:
   people, businesses, products, RFQs (requirements), communities, events and
   courses. Results are scored and grouped by kind. No mock catalogues.
--------------------------------------------------------------------------- */
import { supabase } from "@/lib/supabase";
import { profilePath } from "@/lib/profiles";
import { communityPathSlug } from "@/lib/communities";

export type SearchKind =
  | "person"
  | "business"
  | "product"
  | "rfq"
  | "community"
  | "event"
  | "course";

export type SearchHit = {
  id: string;
  kind: SearchKind;
  title: string;
  subtitle: string;
  href: string;
  imageUrl?: string;
  score: number;
};

export type SearchResults = {
  query: string;
  hits: SearchHit[];
  byKind: Record<SearchKind, SearchHit[]>;
  error?: string;
};

const EMPTY_BY = (): Record<SearchKind, SearchHit[]> => ({
  person: [],
  business: [],
  product: [],
  rfq: [],
  community: [],
  event: [],
  course: [],
});

function s(v: unknown, fb = "") {
  return typeof v === "string" ? v : fb;
}
function n(v: unknown) {
  return typeof v === "number" ? v : Number(v ?? 0) || 0;
}

function escapeIlike(q: string): string {
  return q.replace(/[%_\\]/g, (ch) => `\\${ch}`);
}

function scoreMatch(q: string, ...fields: string[]): number {
  const lower = q.toLowerCase();
  let score = 0;
  for (const f of fields) {
    const v = f.toLowerCase();
    if (!v) continue;
    if (v === lower) score += 100;
    else if (v.startsWith(lower)) score += 60;
    else if (v.includes(lower)) score += 30;
  }
  return score;
}

/** Live multi-entity search. Returns only rows RLS allows for the session. */
export async function liveSearch(
  rawQuery: string,
  opts?: { selfId?: string | null; limitPerKind?: number },
): Promise<SearchResults> {
  const query = rawQuery.trim();
  if (query.length < 2) return { query, hits: [], byKind: EMPTY_BY() };

  const sb = supabase;
  if (!sb) {
    return { query, hits: [], byKind: EMPTY_BY(), error: "Search is unavailable" };
  }

  const limit = Math.min(Math.max(opts?.limitPerKind ?? 8, 3), 20);
  const safe = query.replace(/[%_*,()]/g, " ").replace(/\s+/g, " ").trim();
  if (safe.length < 2) return { query, hits: [], byKind: EMPTY_BY() };

  const pat = `%${escapeIlike(safe)}%`;
  const selfId = opts?.selfId ?? null;

  try {
    const [
      peopleRes,
      bizRes,
      productRes,
      rfqRes,
      communityRes,
      eventRes,
      courseRes,
    ] = await Promise.all([
      sb
        .from("profiles")
        .select("id, handle, name, role, company, city, verified, trust_score, avatar_url")
        .or(
          `name.ilike.${pat},handle.ilike.${pat},company.ilike.${pat},city.ilike.${pat},role.ilike.${pat}`,
        )
        .order("trust_score", { ascending: false })
        .limit(limit),
      sb
        .from("businesses")
        .select(
          "id, slug, name, category, industry, city, verified, trust_score, logo_url, blurb, status, published",
        )
        .eq("status", "active")
        .eq("published", true)
        .or(
          `name.ilike.${pat},category.ilike.${pat},industry.ilike.${pat},city.ilike.${pat},blurb.ilike.${pat},slug.ilike.${pat}`,
        )
        .order("trust_score", { ascending: false })
        .limit(limit),
      sb
        .from("products")
        .select("id, slug, title, price, unit, city, business_id, description")
        .is("deleted_at", null)
        .or(`title.ilike.${pat},city.ilike.${pat},description.ilike.${pat}`)
        .limit(limit)
        .then(async (res) => {
          if (!res.error) return res;
          return sb
            .from("products")
            .select("id, slug, title, price, unit, city, business_id, description")
            .is("deleted_at", null)
            .or(`title.ilike.${pat},city.ilike.${pat},description.ilike.${pat}`)
            .limit(limit);
        }),
      sb
        .from("rfqs")
        .select("id, title, category, city, budget, quantity, status")
        .is("deleted_at", null)
        .eq("status", "open")
        .or(`title.ilike.${pat},category.ilike.${pat},city.ilike.${pat}`)
        .order("created_at", { ascending: false })
        .limit(limit),
      sb
        .from("communities")
        .select("id, slug, name, category, location, member_count, blurb")
        .neq("hidden", true)
        .is("deleted_at", null)
        .or(
          `name.ilike.${pat},category.ilike.${pat},location.ilike.${pat},blurb.ilike.${pat},slug.ilike.${pat}`,
        )
        .order("member_count", { ascending: false })
        .limit(limit),
      sb
        .from("events")
        .select("id, slug, title, host_name, city, mode, starts_at")
        .is("deleted_at", null)
        .or(`title.ilike.${pat},host_name.ilike.${pat},city.ilike.${pat},slug.ilike.${pat}`)
        .order("starts_at", { ascending: true })
        .limit(limit)
        .then(async (res) => {
          if (!res.error) return res;
          return sb
            .from("events")
            .select("id, slug, title, host_name, city, mode, starts_at")
            .is("deleted_at", null)
            .or(`title.ilike.${pat},host_name.ilike.${pat},city.ilike.${pat}`)
            .limit(limit);
        }),
      sb
        .from("courses")
        .select("id, slug, title, mentor_name, category, status")
        .is("deleted_at", null)
        .eq("status", "published")
        .or(`title.ilike.${pat},mentor_name.ilike.${pat},category.ilike.${pat},slug.ilike.${pat}`)
        .limit(limit)
        .then(async (res) => {
          if (!res.error) return res;
          return sb
            .from("courses")
            .select("id, slug, title, mentor_name, category")
            .is("deleted_at", null)
            .or(`title.ilike.${pat},mentor_name.ilike.${pat},category.ilike.${pat}`)
            .limit(limit);
        }),
    ]);

    const byKind = EMPTY_BY();

    for (const r of peopleRes.data ?? []) {
      const id = s(r.id);
      if (!id || (selfId && id === selfId)) continue;
      const name = s(r.name, "Member");
      const handle = s(r.handle);
      const role = s(r.role);
      const company = s(r.company);
      const city = s(r.city);
      byKind.person.push({
        id,
        kind: "person",
        title: name,
        subtitle:
          [role, company, city].filter(Boolean).join(" · ") ||
          (handle ? `@${handle}` : "Member"),
        href: profilePath({ id, handle, selfId }),
        imageUrl: s(r.avatar_url) || undefined,
        score:
          scoreMatch(query, name, handle, company, city, role) +
          (r.verified === true ? 8 : 0) +
          Math.min(20, n(r.trust_score) / 5),
      });
    }

    for (const r of bizRes.data ?? []) {
      const id = s(r.id);
      if (!id) continue;
      const name = s(r.name);
      const slug = s(r.slug) || id;
      const category = s(r.industry) || s(r.category);
      const city = s(r.city);
      byKind.business.push({
        id,
        kind: "business",
        title: name,
        subtitle: [category, city].filter(Boolean).join(" · ") || "Business",
        href: `/business/${encodeURIComponent(slug)}`,
        imageUrl: s(r.logo_url) || undefined,
        score:
          scoreMatch(query, name, category, city, s(r.blurb), slug) +
          (r.verified === true ? 10 : 0) +
          Math.min(15, n(r.trust_score) / 6),
      });
    }

    for (const r of productRes.data ?? []) {
      const id = s(r.id);
      if (!id) continue;
      const title = s(r.title);
      const slug = s(r.slug) || id;
      const priceRaw = r.price;
      const price =
        typeof priceRaw === "number"
          ? `₹${priceRaw.toLocaleString("en-IN")}`
          : s(priceRaw);
      const unit = s(r.unit);
      const city = s(r.city);
      byKind.product.push({
        id,
        kind: "product",
        title,
        subtitle: [[price, unit].filter(Boolean).join("/"), city].filter(Boolean).join(" · "),
        href: `/product/${encodeURIComponent(slug)}`,
        score: scoreMatch(safe, title, city, s(r.description)),
      });
    }

    for (const r of rfqRes.data ?? []) {
      const id = s(r.id);
      if (!id) continue;
      const title = s(r.title);
      const category = s(r.category);
      const city = s(r.city);
      const budget = s(r.budget);
      byKind.rfq.push({
        id,
        kind: "rfq",
        title,
        subtitle:
          [category, city, budget].filter(Boolean).join(" · ") || "Open requirement",
        href: "/marketplace",
        score: scoreMatch(query, title, category, city),
      });
    }

    for (const r of communityRes.data ?? []) {
      const id = s(r.id);
      if (!id) continue;
      const name = s(r.name);
      const slug = communityPathSlug({ id, name, slug: s(r.slug) });
      const members = n(r.member_count);
      byKind.community.push({
        id,
        kind: "community",
        title: name,
        subtitle: [
          s(r.category),
          s(r.location),
          members > 0 ? `${members.toLocaleString("en-IN")} members` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        href: `/community/${encodeURIComponent(slug)}`,
        score:
          scoreMatch(query, name, s(r.category), s(r.location), s(r.blurb)) +
          Math.min(12, members / 100),
      });
    }

    for (const r of eventRes.data ?? []) {
      const id = s(r.id);
      if (!id) continue;
      const title = s(r.title);
      const slug = s(r.slug) || id;
      const host = s(r.host_name);
      const city = s(r.city);
      const mode = s(r.mode);
      byKind.event.push({
        id,
        kind: "event",
        title,
        subtitle: [host, mode, city].filter(Boolean).join(" · "),
        href: `/event/${encodeURIComponent(slug)}`,
        score: scoreMatch(query, title, host, city),
      });
    }

    if (!courseRes.error) {
      for (const r of courseRes.data ?? []) {
        const id = s(r.id);
        if (!id) continue;
        const title = s(r.title);
        const slug = s(r.slug) || id;
        byKind.course.push({
          id,
          kind: "course",
          title,
          subtitle:
            [s(r.mentor_name), s(r.category)].filter(Boolean).join(" · ") || "Course",
          href: `/course/${encodeURIComponent(slug)}`,
          score: scoreMatch(query, title, s(r.mentor_name), s(r.category)),
        });
      }
    }

    const hits = [
      ...byKind.person,
      ...byKind.business,
      ...byKind.product,
      ...byKind.rfq,
      ...byKind.community,
      ...byKind.event,
      ...byKind.course,
    ].sort((a, b) => b.score - a.score);

    return { query, hits, byKind };
  } catch (e) {
    return {
      query,
      hits: [],
      byKind: EMPTY_BY(),
      error: e instanceof Error ? e.message : "Search failed",
    };
  }
}

export const SEARCH_GROUP_ORDER: SearchKind[] = [
  "person",
  "business",
  "product",
  "rfq",
  "community",
  "event",
  "course",
];

/**
 * The surface switch each result kind belongs to.
 *
 * Search reaches straight past navigation, so hiding the Products tab is not
 * enough on its own — typing a product name would still list products and open
 * a product page. Kinds with no entry here are always searchable.
 */
export const SEARCH_KIND_GATE: Partial<
  Record<SearchKind, "products" | "requirements" | "learning">
> = {
  product: "products",
  rfq: "requirements",
  course: "learning",
};

export const SEARCH_GROUP_LABEL: Record<SearchKind, string> = {
  person: "People",
  business: "Businesses",
  product: "Products",
  rfq: "Requirements",
  community: "Communities",
  event: "Events",
  course: "Learning",
};

/** Ionicons name per kind, for result rows. */
export const SEARCH_KIND_ICON: Record<SearchKind, string> = {
  person: "person-outline",
  business: "business-outline",
  product: "pricetag-outline",
  rfq: "clipboard-outline",
  community: "people-outline",
  event: "calendar-outline",
  course: "school-outline",
};
