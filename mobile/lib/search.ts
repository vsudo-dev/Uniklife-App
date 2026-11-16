/* ---------------------------------------------------------------------------
   Universal live search — native mirror of the web frontend/src/lib/search.ts.

   Queries Supabase for everything the signed-in user can see under RLS:
   people, businesses, communities, events and
   courses. Results are scored and grouped by kind. No mock catalogues.
--------------------------------------------------------------------------- */
import { supabase } from "@/lib/supabase";
import { profilePath } from "@/lib/profiles";
import { communityPathSlug } from "@/lib/communities";

export type SearchKind =
  | "person"
  | "business"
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
  opts?: {
    selfId?: string | null;
    limitPerKind?: number;
    /** Include communities. Off unless the caller passes `surfaces.communities`
        — the section is opt-in (lib/surfaces.ts), so no query fires for it. */
    communities?: boolean;
  },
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
      /* Businesses go through the same universal search as the directory
         (search_directory, 0264): name, category, city, district, business
         phone, and the OWNER's name and mobile in any format — so "8184839498"
         or "+91 81848 39498" finds the business. The raw query is passed, not
         `safe`, because the RPC does its own digit normalisation. */
      Promise.resolve(
        sb.rpc("search_directory", { p_q: query, p_limit: limit, p_offset: 0 }),
      ).then(
        (res) => ({
          data: (Array.isArray(res.data) ? res.data : []) as Record<string, unknown>[],
          error: res.error,
        }),
        () => ({ data: [] as Record<string, unknown>[], error: null }),
      ),
      !opts?.communities
        ? Promise.resolve({ data: [] as Record<string, unknown>[], error: null })
        : sb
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

    const digits = query.replace(/\D/g, "");
    for (const r of bizRes.data ?? []) {
      const id = s(r.id);
      if (!id) continue;
      const status = s(r.status, "active");
      if (status === "deleted" || status === "suspended" || status === "draft") continue;
      const name = s(r.name);
      const slug = s(r.slug) || id;
      // The business's own category text first; industry only as a fallback.
      const category = s(r.category) || s(r.industry);
      const city = s(r.city);
      byKind.business.push({
        id,
        kind: "business",
        title: name,
        subtitle: [category, city].filter(Boolean).join(" · ") || "Business",
        href: `/business/${encodeURIComponent(slug)}`,
        imageUrl: s(r.logo_url) || undefined,
        score:
          // The RPC also matches owner name / mobile, which scoreMatch cannot
          // see — such a hit still deserves a place, a mobile number most of all.
          (scoreMatch(query, name, category, city, s(r.blurb), slug) ||
            (digits.length >= 4 ? 60 : 25)) +
          (r.verified === true ? 10 : 0) +
          Math.min(15, n(r.trust_score) / 6),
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
  "community",
  "event",
  "course",
];

/**
 * The surface switch each result kind belongs to.
 *
 * Search reaches straight past navigation, so hiding the Products tab is not
 * enough on its own — typing a course name would still list courses and open a
 * course page. Kinds with no entry here are always searchable.
 */
export const SEARCH_KIND_GATE: Partial<Record<SearchKind, "learning" | "communities">> = {
  course: "learning",
  community: "communities",
};

export const SEARCH_GROUP_LABEL: Record<SearchKind, string> = {
  person: "People",
  business: "Businesses",
  community: "Communities",
  event: "Events",
  course: "Learning",
};

/** Ionicons name per kind, for result rows. */
export const SEARCH_KIND_ICON: Record<SearchKind, string> = {
  person: "person-outline",
  business: "business-outline",
  community: "people-outline",
  event: "calendar-outline",
  course: "school-outline",
};
