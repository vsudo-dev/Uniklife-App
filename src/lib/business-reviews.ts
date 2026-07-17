"use client";

import { supabase } from "@/lib/supabase/client";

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
  /** counts for stars 5..1 */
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

export async function fetchBusinessReviews(
  businessId: string,
  limit = 50,
): Promise<{ reviews: BusinessReview[]; error?: string }> {
  if (!supabase) return { reviews: [], error: "Supabase is not configured" };
  if (!isUuid(businessId)) return { reviews: [] };

  const { data, error } = await supabase
    .from("reviews")
    .select(
      "id, subject_id, author_id, rating, body, created_at, author:profiles!reviews_author_id_fkey(name, company, city, avatar_url)",
    )
    .eq("subject_type", "business")
    .eq("subject_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    // Fallback without join
    const plain = await supabase
      .from("reviews")
      .select("id, subject_id, author_id, rating, body, created_at")
      .eq("subject_type", "business")
      .eq("subject_id", businessId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (plain.error || !plain.data?.length) {
      return { reviews: [], error: error.message };
    }
    const ids = [...new Set(plain.data.map((r) => s((r as { author_id: string }).author_id)))];
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name, company, city, avatar_url")
      .in("id", ids);
    const byId = new Map(
      (profiles ?? []).map((p) => [s((p as { id: string }).id), p as Row]),
    );
    return {
      reviews: plain.data.map((r) => {
        const row = r as Row;
        const a = byId.get(s(row.author_id)) ?? {};
        return mapReview(row, a);
      }),
    };
  }

  return {
    reviews: (data ?? []).map((r) => {
      const row = r as Row;
      const author = (row.author ?? {}) as Row;
      return mapReview(row, author);
    }),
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

export async function submitBusinessReview(input: {
  businessId: string;
  rating: number;
  body?: string;
}): Promise<{ review?: BusinessReview; error?: string }> {
  const sb = supabase;
  if (!sb) return { error: "Supabase is not configured" };
  if (!isUuid(input.businessId)) {
    return { error: "This business isn’t synced yet — open it after it’s saved to the cloud" };
  }

  const { data: auth } = await sb.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in to rate this business" };

  const rating = Math.min(5, Math.max(1, Math.round(input.rating)));
  const body = (input.body || "").trim();

  // Upsert-style: update if exists
  const { data: existing } = await sb
    .from("reviews")
    .select("id")
    .eq("subject_type", "business")
    .eq("subject_id", input.businessId)
    .eq("author_id", uid)
    .maybeSingle();

  if (existing?.id) {
    const { data, error } = await sb
      .from("reviews")
      .update({ rating, body: body || null })
      .eq("id", existing.id)
      .select("id, subject_id, author_id, rating, body, created_at")
      .single();
    if (error) return { error: error.message };
    const { data: profile } = await sb
      .from("profiles")
      .select("name, company, city, avatar_url")
      .eq("id", uid)
      .maybeSingle();
    return {
      review: mapReview(data as Row, (profile ?? {}) as Row),
    };
  }

  const { data, error } = await sb
    .from("reviews")
    .insert({
      subject_type: "business",
      subject_id: input.businessId,
      author_id: uid,
      rating,
      body: body || null,
    })
    .select("id, subject_id, author_id, rating, body, created_at")
    .single();

  if (error) {
    if (/unique|duplicate/i.test(error.message)) {
      return { error: "You already reviewed this business — your rating was updated" };
    }
    return { error: error.message };
  }

  const { data: profile } = await sb
    .from("profiles")
    .select("name, company, city, avatar_url")
    .eq("id", uid)
    .maybeSingle();

  return {
    review: mapReview(data as Row, (profile ?? {}) as Row),
  };
}

export async function fetchBusinessRatingSummary(
  businessId: string,
): Promise<{ average: number; count: number }> {
  if (!supabase || !isUuid(businessId)) return { average: 0, count: 0 };
  // Prefer denormalized columns on businesses (kept in sync by trigger)
  const { data } = await supabase
    .from("businesses")
    .select("rating, review_count")
    .eq("id", businessId)
    .maybeSingle();
  if (data) {
    return {
      average: n((data as { rating?: number }).rating),
      count: n((data as { review_count?: number }).review_count),
    };
  }
  return { average: 0, count: 0 };
}

export function formatReviewDate(iso: string): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days < 1) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}
