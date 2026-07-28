/**
 * Business reviews — the real `reviews` table, mirroring web
 * `src/lib/business-reviews.ts`.
 *
 * WHY THIS EXISTS
 *
 * The mobile business page had no reviews data layer at all, so its Reviews tab
 * was fabricated: a hardcoded [70, 20, 6, 3, 1] star distribution rendered for
 * every business regardless of its actual ratings, an invented "AI: Most
 * mentioned — quality, response time…" line, and two named reviewers ("Priya S.",
 * "Amit K.") with invented quotes shown on every profile. The Overview tab
 * carried a third fake testimonial attributed to a "Verified customer".
 *
 * Web has read the real table the whole time. This is the same queries so both
 * platforms agree, including the join fallback for when the FK alias is
 * unavailable.
 */
import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";

export type BusinessReview = {
  id: string;
  businessId: string;
  authorId: string;
  authorName: string;
  authorCompany?: string;
  authorCity?: string;
  authorAvatar?: string;
  rating: number;
  body: string;
  createdAt: string;
};

export type RatingBreakdown = {
  average: number;
  count: number;
  /** Counts for stars 5..1. */
  dist: [number, number, number, number, number];
};

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

function isUuid(id: string) {
  return /^[0-9a-f-]{36}$/i.test(id);
}

export function emptyBreakdown(): RatingBreakdown {
  return { average: 0, count: 0, dist: [0, 0, 0, 0, 0] };
}

/** Derived from the rows on screen, so the bars always match the listed reviews. */
export function computeBreakdown(reviews: BusinessReview[]): RatingBreakdown {
  if (!reviews.length) return emptyBreakdown();
  const dist: [number, number, number, number, number] = [0, 0, 0, 0, 0];
  let sum = 0;
  for (const r of reviews) {
    const star = Math.min(5, Math.max(1, Math.round(r.rating)));
    dist[5 - star] += 1;
    sum += star;
  }
  return {
    average: Math.round((sum / reviews.length) * 10) / 10,
    count: reviews.length,
    dist,
  };
}

function mapReview(row: Row, author: Row): BusinessReview {
  return {
    id: s(row.id),
    businessId: s(row.subject_id),
    authorId: s(row.author_id),
    authorName: s(author.name, "Member"),
    authorCompany: s(author.company) || undefined,
    authorCity: s(author.city) || undefined,
    authorAvatar: s(author.avatar_url) || undefined,
    rating: Math.min(5, Math.max(1, n(row.rating))),
    body: s(row.body),
    createdAt: s(row.created_at),
  };
}

export async function fetchBusinessReviews(
  businessId: string,
  limit = 50,
): Promise<{ reviews: BusinessReview[]; error?: string }> {
  if (!supabase) return { reviews: [], error: "Cloud is offline" };
  // Directory rows can carry a non-uuid local id; that is not an error, there are
  // simply no reviews to read for it yet.
  if (!isUuid(businessId)) return { reviews: [] };

  const { data, error } = await supabase
    .from("reviews")
    .select(
      "id, subject_id, author_id, rating, body, created_at, author:profiles!reviews_author_id_fkey(name, company, city, avatar_url)",
    )
    .is("deleted_at", null)
    .eq("subject_type", "business")
    .eq("subject_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    // Retry without the join, then attach authors in one extra query.
    const plain = await supabase
      .from("reviews")
      .select("id, subject_id, author_id, rating, body, created_at")
      .is("deleted_at", null)
      .eq("subject_type", "business")
      .eq("subject_id", businessId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (plain.error || !plain.data?.length) {
      return { reviews: [], error: error.message };
    }
    const ids = [
      ...new Set(plain.data.map((r) => s((r as { author_id: string }).author_id))),
    ].filter(Boolean);
    const { data: profiles } = ids.length
      ? await supabase
          .from("profiles")
          .select("id, name, company, city, avatar_url")
          .in("id", ids)
      : { data: [] };
    const byId = new Map(
      (profiles ?? []).map((p) => [s((p as { id: string }).id), p as Row]),
    );
    return {
      reviews: plain.data.map((r) => {
        const row = r as Row;
        return mapReview(row, byId.get(s(row.author_id)) ?? {});
      }),
    };
  }

  return {
    reviews: (data ?? []).map((r) => {
      const row = r as Row;
      return mapReview(row, (row.author ?? {}) as Row);
    }),
  };
}

/**
 * Rate a business. One review per author per business — a repeat submission
 * updates the existing row rather than stacking a second rating.
 */
export async function submitBusinessReview(input: {
  businessId: string;
  rating: number;
  body?: string;
}): Promise<{ review?: BusinessReview; error?: string }> {
  const sb = supabase;
  if (!sb) return { error: "Cloud is offline" };
  if (!isUuid(input.businessId)) {
    return { error: "This business isn’t synced yet — try again in a moment" };
  }

  const uid = await currentUserId();
  if (!uid) return { error: "Sign in to rate this business" };

  const rating = Math.min(5, Math.max(1, Math.round(input.rating)));
  const body = (input.body || "").trim();

  const { data: existing } = await sb
    .from("reviews")
    .select("id")
    .is("deleted_at", null)
    .eq("subject_type", "business")
    .eq("subject_id", input.businessId)
    .eq("author_id", uid)
    .maybeSingle();

  const authorPromise = sb
    .from("profiles")
    .select("name, company, city, avatar_url")
    .eq("id", uid)
    .maybeSingle();

  if (existing?.id) {
    const [{ data, error }, { data: profile }] = await Promise.all([
      sb
        .from("reviews")
        .update({ rating, body: body || null })
        .eq("id", existing.id)
        .select("id, subject_id, author_id, rating, body, created_at")
        .single(),
      authorPromise,
    ]);
    if (error) return { error: error.message };
    return { review: mapReview(data as Row, (profile ?? {}) as Row) };
  }

  const [{ data, error }, { data: profile }] = await Promise.all([
    sb
      .from("reviews")
      .insert({
        subject_type: "business",
        subject_id: input.businessId,
        author_id: uid,
        rating,
        body: body || null,
      })
      .select("id, subject_id, author_id, rating, body, created_at")
      .single(),
    authorPromise,
  ]);

  if (error) {
    // A unique constraint means a concurrent submit won; the rating still landed.
    if (/unique|duplicate/i.test(error.message)) {
      return { error: "You already reviewed this business — your rating was updated" };
    }
    return { error: error.message };
  }

  return { review: mapReview(data as Row, (profile ?? {}) as Row) };
}

/** My existing review for this business, so the sheet opens pre-filled. */
export async function fetchMyBusinessReview(
  businessId: string,
): Promise<BusinessReview | null> {
  if (!supabase || !isUuid(businessId)) return null;
  const uid = await currentUserId();
  if (!uid) return null;
  const { data } = await supabase
    .from("reviews")
    .select("id, subject_id, author_id, rating, body, created_at")
    .is("deleted_at", null)
    .eq("subject_type", "business")
    .eq("subject_id", businessId)
    .eq("author_id", uid)
    .maybeSingle();
  return data ? mapReview(data as Row, {}) : null;
}

export function formatReviewDate(iso: string): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days < 1) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
