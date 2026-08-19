"use client";

/**
 * Unified live search — queries Supabase for content the signed-in user can
 * access under RLS (published businesses, public profiles, communities, etc.).
 * No mock / seed catalogues.
 */

import { profilePath } from "@/lib/profiles";
import { communityPathSlug, slugify } from "@/lib/entities";
import { supabase } from "@/lib/supabase/client";

export type SearchKind =
  | "person"
  | "business"
  | "product"
  | "community"
  | "event"
  | "course"
  | "post";

export type SearchHit = {
  id: string;
  kind: SearchKind;
  title: string;
  subtitle: string;
  href: string;
  /** Optional image for richer UI later */
  imageUrl?: string;
  score: number;
};

export type SearchResults = {
  query: string;
  hits: SearchHit[];
  byKind: Record<SearchKind, SearchHit[]>;
  loading: boolean;
  error?: string;
};

const EMPTY_BY: Record<SearchKind, SearchHit[]> = {
  person: [],
  business: [],
  product: [],
  community: [],
  event: [],
  course: [],
  post: [],
};

function s(v: unknown, fb = "") {
  return typeof v === "string" ? v : fb;
}
function n(v: unknown) {
  return typeof v === "number" ? v : Number(v ?? 0) || 0;
}

/** Escape % _ for PostgREST ilike patterns */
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

/**
 * Live multi-entity search. Returns only rows RLS allows for the current session.
 */
export async function liveSearch(
  rawQuery: string,
  opts?: { selfId?: string | null; limitPerKind?: number },
): Promise<SearchResults> {
  const query = rawQuery.trim();
  if (query.length < 2) {
    return { query, hits: [], byKind: { ...EMPTY_BY }, loading: false };
  }

  const sb = supabase;
  if (!sb) {
    return {
      query,
      hits: [],
      byKind: { ...EMPTY_BY },
      loading: false,
      error: "Search is unavailable",
    };
  }

  const limit = Math.min(Math.max(opts?.limitPerKind ?? 8, 3), 20);
  // Strip PostgREST filter metacharacters so .or() stays valid
  const safe = query.replace(/[%_*,()]/g, " ").replace(/\s+/g, " ").trim();
  if (safe.length < 2) {
    return { query, hits: [], byKind: { ...EMPTY_BY }, loading: false };
  }
  const pat = `%${escapeIlike(safe)}%`;
  const selfId = opts?.selfId ?? null;

  try {
    const [peopleRes, bizRes, productRes, communityRes, eventRes, courseRes] =
      await Promise.all([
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
        // Prefer soft-delete filter; fall back if column missing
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
              .or(`title.ilike.${pat},city.ilike.${pat},description.ilike.${pat}`)
              .limit(limit);
          }),
        sb
          .from("communities")
          .select("id, slug, name, category, location, member_count, blurb")
          .neq("hidden", true)
          .or(
            `name.ilike.${pat},category.ilike.${pat},location.ilike.${pat},blurb.ilike.${pat},slug.ilike.${pat}`,
          )
          .order("member_count", { ascending: false })
          .limit(limit),
        sb
          .from("events")
          .select("id, slug, title, host_name, city, mode, starts_at")
          .or(
            `title.ilike.${pat},host_name.ilike.${pat},city.ilike.${pat},slug.ilike.${pat}`,
          )
          .order("starts_at", { ascending: true })
          .limit(limit)
          .then(async (res) => {
            if (!res.error) return res;
            return sb
              .from("events")
              .select("id, slug, title, host_name, city, mode, starts_at")
              .or(`title.ilike.${pat},host_name.ilike.${pat},city.ilike.${pat}`)
              .limit(limit);
          }),
        // Published courses when status exists; else any courses
        sb
          .from("courses")
          .select("id, slug, title, mentor_name, category, status")
          .eq("status", "published")
          .or(
            `title.ilike.${pat},mentor_name.ilike.${pat},category.ilike.${pat},slug.ilike.${pat}`,
          )
          .limit(limit)
          .then(async (res) => {
            if (!res.error) return res;
            return sb
              .from("courses")
              .select("id, slug, title, mentor_name, category")
              .or(`title.ilike.${pat},mentor_name.ilike.${pat},category.ilike.${pat}`)
              .limit(limit);
          }),
      ]);

    const byKind: Record<SearchKind, SearchHit[]> = {
      person: [],
      business: [],
      product: [],
      community: [],
      event: [],
      course: [],
      post: [],
    };

    // People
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
        subtitle: [role, company, city].filter(Boolean).join(" · ") || (handle ? `@${handle}` : "Member"),
        href: profilePath({ id, handle, name, selfId }),
        imageUrl: s(r.avatar_url) || undefined,
        score:
          scoreMatch(query, name, handle, company, city, role) +
          (r.verified === true ? 8 : 0) +
          Math.min(20, n(r.trust_score) / 5),
      });
    }

    // Businesses (only active + published — matches directory RLS)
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

    // Products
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
        subtitle: [[price, unit].filter(Boolean).join("/"), city]
          .filter(Boolean)
          .join(" · "),
        href: `/product/${encodeURIComponent(slug)}`,
        score: scoreMatch(safe, title, city, s(r.description)),
      });
    }

    // Communities
    for (const r of communityRes.data ?? []) {
      const id = s(r.id);
      if (!id) continue;
      const name = s(r.name);
      const slug = communityPathSlug({
        id,
        name,
        slug: s(r.slug) || undefined,
      });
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
        score: scoreMatch(query, name, s(r.category), s(r.location), s(r.blurb)) + Math.min(12, members / 100),
      });
    }

    // Events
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

    // Courses (published only)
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
          subtitle: [s(r.mentor_name), s(r.category)].filter(Boolean).join(" · ") || "Course",
          href: `/course/${encodeURIComponent(slug)}`,
          score: scoreMatch(query, title, s(r.mentor_name), s(r.category)),
        });
      }
    }

    // Fallback: if PostgREST rejected escaped pattern, try simpler filter without escape
    // (already handled by empty arrays on error)

    const hits = [
      ...byKind.person,
      ...byKind.business,
      ...byKind.product,
      ...byKind.community,
      ...byKind.event,
      ...byKind.course,
    ].sort((a, b) => b.score - a.score);

    return { query, hits, byKind, loading: false };
  } catch (e) {
    return {
      query,
      hits: [],
      byKind: { ...EMPTY_BY },
      loading: false,
      error: e instanceof Error ? e.message : "Search failed",
    };
  }
}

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
  course: "learning",
};

/** Map palette group labels to search kinds */
export const SEARCH_GROUP: Record<SearchKind, string> = {
  person: "People",
  business: "Businesses",
  product: "Products",
  community: "Communities",
  event: "Events",
  course: "Learning",
  post: "Posts",
};

export function searchKindFromGroup(group: string): SearchKind | null {
  const g = group.toLowerCase();
  if (g === "people") return "person";
  if (g === "businesses") return "business";
  if (g === "products") return "product";
  if (g === "communities") return "community";
  if (g === "events") return "event";
  if (g === "learning") return "course";
  if (g === "posts") return "post";
  return null;
}

/** Build explore-style filter chips from live hits */
export function uniqueFromHits(hits: SearchHit[], max = 6): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const h of hits) {
    const parts = h.subtitle.split("·").map((p) => p.trim()).filter(Boolean);
    for (const p of parts) {
      const k = p.toLowerCase();
      if (seen.has(k) || p.length < 2) continue;
      seen.add(k);
      out.push(p);
      if (out.length >= max) return out;
    }
  }
  return out;
}

export { slugify };
