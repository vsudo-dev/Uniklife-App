/**
 * Business leaderboard — web `src/lib/leaderboard.ts` (RN, no Lucide).
 */
import { supabase } from "@/lib/supabase";

export type RepBreakdown = {
  business: number;
  growth: number;
  marketplace: number;
  community: number;
  trust: number;
  reviews: number;
  learning: number;
  followers: number;
  events: number;
  ai: number;
};

export type FanLevel = {
  name: string;
  min: number;
  max: number;
};

export const FAN_LEVELS: FanLevel[] = [
  { name: "Explorer", min: 0, max: 100 },
  { name: "Contributor", min: 101, max: 500 },
  { name: "Professional", min: 501, max: 2000 },
  { name: "Influencer", min: 2001, max: 10000 },
  { name: "Leader", min: 10001, max: 50000 },
  { name: "Business Icon", min: 50001, max: 100000 },
  { name: "Legend", min: 100001, max: Infinity },
];

export function fanLevel(fans: number): FanLevel {
  return FAN_LEVELS.find((l) => fans >= l.min && fans <= l.max) ?? FAN_LEVELS[0];
}

export function nextMilestone(fans: number): {
  level: FanLevel;
  next: FanLevel | null;
  remaining: number;
  progress: number;
} {
  const idx = FAN_LEVELS.findIndex((l) => fans >= l.min && fans <= l.max);
  const level = FAN_LEVELS[idx] ?? FAN_LEVELS[0];
  const next = FAN_LEVELS[idx + 1] ?? null;
  if (!next) return { level, next: null, remaining: 0, progress: 100 };
  const span = next.min - level.min;
  const progress = Math.round(((fans - level.min) / span) * 100);
  return {
    level,
    next,
    remaining: next.min - fans,
    progress: Math.min(100, Math.max(0, progress)),
  };
}

export const REP_WEIGHTS: {
  key: keyof RepBreakdown;
  label: string;
  weight: number;
}[] = [
  { key: "growth", label: "Business Growth", weight: 0.16 },
  { key: "business", label: "Business Influence", weight: 0.14 },
  { key: "marketplace", label: "Marketplace", weight: 0.14 },
  { key: "community", label: "Community", weight: 0.12 },
  { key: "trust", label: "Trust", weight: 0.12 },
  { key: "reviews", label: "Reviews", weight: 0.08 },
  { key: "learning", label: "Learning", weight: 0.08 },
  { key: "followers", label: "Followers", weight: 0.06 },
  { key: "events", label: "Events", weight: 0.06 },
  { key: "ai", label: "AI Contribution", weight: 0.04 },
];

export function reputationOf(b: RepBreakdown): number {
  const sum = REP_WEIGHTS.reduce((acc, w) => acc + w.weight * b[w.key], 0);
  return Math.round(sum * 10);
}

export type Leader = {
  id: string;
  name: string;
  role: string;
  company: string;
  city: string;
  verified: boolean;
  trust: number;
  fans: number;
  breakdown: RepBreakdown;
  posts: number;
  reviews: number;
  products: number;
  avatarUrl?: string;
  handle?: string;
  scopes: string[];
};

export type RankedLeader = Leader & { rank: number; reputation: number };

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function scopesFrom(p: {
  verified: boolean;
  products: number;
  company: string;
  role: string;
}): string[] {
  const s: string[] = [];
  if (p.verified) s.push("verified");
  if (p.products > 0) s.push("marketplace", "suppliers");
  if (/manufactur|mill|factory/i.test(p.company + p.role)) s.push("manufacturers");
  if (/mentor|coach/i.test(p.role)) s.push("mentors", "learning");
  if (p.company) s.push("msme");
  return s.length ? s : ["global"];
}

export function breakdownFromActivity(input: {
  trust: number;
  verified: boolean;
  products: number;
  posts: number;
  reviews: number;
  communities: number;
  events: number;
  courses: number;
  followers: number;
  hasCompany?: boolean;
}): RepBreakdown {
  const trust = clamp100(input.trust);
  return {
    trust,
    business: clamp100(
      (input.verified ? 40 : 10) +
        Math.min(50, input.products * 8) +
        (input.hasCompany ? 10 : 0),
    ),
    growth: clamp100(input.posts * 4 + input.products * 6),
    marketplace: clamp100(input.products * 12 + input.reviews * 8),
    community: clamp100(input.communities * 15 + input.posts * 2),
    reviews: clamp100(input.reviews * 18),
    learning: clamp100(input.courses * 20),
    followers: clamp100(input.followers * 5),
    events: clamp100(input.events * 12),
    ai: 0,
  };
}

function leaderFromActivity(p: {
  id: string;
  name: string;
  role: string;
  company: string;
  city: string;
  verified: boolean;
  trust: number;
  posts: number;
  postLikes: number;
  products: number;
  reviews: number;
  communities: number;
  events: number;
  courses: number;
  followers: number;
  avatarUrl?: string;
  handle?: string;
}): Leader {
  const breakdown = breakdownFromActivity({
    trust: p.trust,
    verified: p.verified,
    products: p.products,
    posts: p.posts,
    reviews: p.reviews,
    communities: p.communities,
    events: p.events,
    courses: p.courses,
    followers: p.followers,
    hasCompany: !!p.company,
  });
  const fans =
    p.followers * 3 +
    p.posts * 2 +
    p.postLikes +
    p.products * 5 +
    (p.verified ? 40 : 0) +
    Math.round(p.trust);
  return {
    id: p.id,
    name: p.name,
    role: p.role,
    company: p.company,
    city: p.city,
    verified: p.verified,
    trust: p.trust,
    fans,
    breakdown,
    posts: p.posts,
    reviews: p.reviews,
    products: p.products,
    avatarUrl: p.avatarUrl,
    handle: p.handle,
    scopes: scopesFrom({
      verified: p.verified,
      products: p.products,
      company: p.company,
      role: p.role,
    }),
  };
}

export function rankLeaders(leaders: Leader[], query = ""): RankedLeader[] {
  const q = query.trim().toLowerCase();
  return leaders
    .filter(
      (l) =>
        !q ||
        l.name.toLowerCase().includes(q) ||
        l.company.toLowerCase().includes(q) ||
        l.city.toLowerCase().includes(q) ||
        (l.handle || "").toLowerCase().includes(q),
    )
    .map((l) => ({ ...l, reputation: reputationOf(l.breakdown) }))
    .sort(
      (a, b) =>
        b.reputation - a.reputation || b.trust - a.trust || b.fans - a.fans,
    )
    .map((l, i) => ({ ...l, rank: i + 1 }));
}

function countBy(
  rows: Record<string, unknown>[] | null | undefined,
  key: string,
): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows ?? []) {
    const id = String(r[key] ?? "");
    if (!id) continue;
    m.set(id, (m.get(id) ?? 0) + 1);
  }
  return m;
}

export async function fetchLeaderboard(): Promise<{
  leaders: Leader[];
  error?: string;
}> {
  if (!supabase) {
    return { leaders: [], error: "Cloud is offline" };
  }

  const { data: profiles, error } = await supabase
    .from("profiles")
    .select("id, name, handle, role, company, city, verified, trust_score, avatar_url")
    .not("name", "is", null)
    .order("trust_score", { ascending: false })
    .limit(150);

  if (error) {
    return { leaders: [], error: error.message || "Could not load leaderboard." };
  }

  const realProfiles = (profiles ?? []).filter(
    (p) => String((p as { name?: string }).name ?? "").trim().length > 0,
  );
  if (!realProfiles.length) return { leaders: [] };

  const ids = realProfiles.map((p) => String((p as { id: string }).id));

  const [postsRes, bizRes, followsRes, enrollRes, eventRes, memberRes] =
    await Promise.all([
      supabase.from("posts")
      .select("author_id, like_count")
      .is("deleted_at", null).in("author_id", ids),
      supabase.from("businesses").select("owner_id, review_count, id").in("owner_id", ids),
      supabase.from("follows").select("following_id").in("following_id", ids),
      supabase.from("enrollments").select("user_id").in("user_id", ids),
      supabase.from("event_registrations").select("user_id").in("user_id", ids),
      supabase.from("community_members").select("user_id").in("user_id", ids),
    ]);

  const postCount = new Map<string, number>();
  const postLikes = new Map<string, number>();
  for (const row of (postsRes.data ?? []) as {
    author_id: string;
    like_count?: number;
  }[]) {
    const id = String(row.author_id ?? "");
    if (!id) continue;
    postCount.set(id, (postCount.get(id) ?? 0) + 1);
    postLikes.set(id, (postLikes.get(id) ?? 0) + (Number(row.like_count) || 0));
  }

  const followCount = countBy(
    followsRes.data as Record<string, unknown>[] | null,
    "following_id",
  );
  const enrollCount = countBy(
    enrollRes.data as Record<string, unknown>[] | null,
    "user_id",
  );
  const eventCount = countBy(
    eventRes.data as Record<string, unknown>[] | null,
    "user_id",
  );
  const communityCount = countBy(
    memberRes.data as Record<string, unknown>[] | null,
    "user_id",
  );

  const productCount = new Map<string, number>();
  const reviewCount = new Map<string, number>();
  const bizIds = (bizRes.data ?? []).map((b) =>
    String((b as { id: string }).id),
  );
  const ownerByBiz = new Map(
    (bizRes.data ?? []).map((b) => [
      String((b as { id: string }).id),
      String((b as { owner_id: string }).owner_id),
    ]),
  );
  for (const b of bizRes.data ?? []) {
    const owner = String((b as { owner_id: string }).owner_id);
    if (!owner) continue;
    const reviews =
      Number((b as { review_count?: number }).review_count ?? 0) || 0;
    reviewCount.set(owner, (reviewCount.get(owner) ?? 0) + reviews);
  }
  if (bizIds.length) {
    const withSoft = await supabase
      .from("products")
      .select("business_id")
      .is("deleted_at", null)
      .in("business_id", bizIds);
    for (const p of withSoft.data ?? []) {
      const owner = ownerByBiz.get(
        String((p as { business_id: string }).business_id),
      );
      if (!owner) continue;
      productCount.set(owner, (productCount.get(owner) ?? 0) + 1);
    }
  }

  const leaders = realProfiles.map((raw) => {
    const p = raw as Record<string, unknown>;
    const id = String(p.id);
    const avatar =
      typeof p.avatar_url === "string" ? p.avatar_url.trim() : "";
    const handle = typeof p.handle === "string" ? p.handle.trim() : "";
    return leaderFromActivity({
      id,
      name: String(p.name || "").trim(),
      role: String(p.role || "").trim(),
      company: String(p.company || "").trim(),
      city: String(p.city || "").trim(),
      verified: p.verified === true,
      trust: Number(p.trust_score ?? 0) || 0,
      posts: postCount.get(id) ?? 0,
      postLikes: postLikes.get(id) ?? 0,
      products: productCount.get(id) ?? 0,
      reviews: reviewCount.get(id) ?? 0,
      communities: communityCount.get(id) ?? 0,
      events: eventCount.get(id) ?? 0,
      courses: enrollCount.get(id) ?? 0,
      followers: followCount.get(id) ?? 0,
      avatarUrl: avatar || undefined,
      handle: handle || undefined,
    });
  });

  return { leaders };
}

export const POINT_GUIDE: {
  id: string;
  title: string;
  description: string;
  icon: string;
  actions: { label: string; points: string }[];
}[] = [
  {
    id: "posts",
    title: "Posts & feed",
    description: "Share updates, insights and wins.",
    icon: "newspaper-outline",
    actions: [
      { label: "Publish a business update", points: "+5" },
      { label: "Post gets 10+ reactions", points: "+8" },
      { label: "Share an achievement", points: "+12" },
    ],
  },
  {
    id: "marketplace",
    title: "Marketplace",
    description: "Trade activity builds real reputation.",
    icon: "storefront-outline",
    actions: [
      { label: "List a product", points: "+8" },
      { label: "Respond to an RFQ", points: "+12" },
      { label: "Complete a verified order", points: "+25" },
    ],
  },
  {
    id: "community",
    title: "Community",
    description: "Helpful answers beat empty likes.",
    icon: "people-outline",
    actions: [
      { label: "Join a community", points: "+4" },
      { label: "Answer a question", points: "+10" },
      { label: "Daily participation", points: "+6" },
    ],
  },
  {
    id: "learning",
    title: "Learning & events",
    description: "Courses and live events grow standing.",
    icon: "school-outline",
    actions: [
      { label: "Complete a lesson", points: "+4" },
      { label: "Finish a course", points: "+30" },
      { label: "Attend an event", points: "+15" },
    ],
  },
];
