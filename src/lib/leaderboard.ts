import type { LucideIcon } from "lucide-react";
import {
  Award,
  Crown,
  Factory,
  GraduationCap,
  Handshake,
  Lightbulb,
  Rocket,
  Ship,
  Store,
  Users,
} from "lucide-react";
import type { TrustLevel } from "@/lib/trust";

/* ---------------------------------------------------------------------------
   Business Leaderboard & Reputation System
   Rankings reward business value, not popularity. Fans represent trust and
   influence, not vanity. Business growth always outweighs social engagement.
--------------------------------------------------------------------------- */

/* ------------------------------ Fan levels ------------------------------- */

export type FanLevel = {
  name: string;
  min: number;
  max: number;
  cls: string; // text + bg pill classes
  ring: string; // gradient ring for avatars/podium
};

export const FAN_LEVELS: FanLevel[] = [
  { name: "Explorer", min: 0, max: 100, cls: "bg-ink-3/10 text-ink-2", ring: "from-slate-400 to-slate-500" },
  { name: "Contributor", min: 101, max: 500, cls: "bg-community/10 text-community", ring: "from-emerald-400 to-teal-500" },
  { name: "Professional", min: 501, max: 2000, cls: "bg-brand/10 text-brand", ring: "from-sky-400 to-indigo-500" },
  { name: "Influencer", min: 2001, max: 10000, cls: "bg-ai/10 text-ai", ring: "from-violet-400 to-fuchsia-500" },
  { name: "Leader", min: 10001, max: 50000, cls: "bg-analytics/10 text-analytics", ring: "from-cyan-400 to-blue-500" },
  { name: "Business Icon", min: 50001, max: 100000, cls: "bg-market/10 text-market", ring: "from-orange-400 to-pink-500" },
  { name: "Legend", min: 100001, max: Infinity, cls: "bg-gold/15 text-gold", ring: "from-amber-400 to-yellow-500" },
];

export function fanLevel(fans: number): FanLevel {
  return FAN_LEVELS.find((l) => fans >= l.min && fans <= l.max) ?? FAN_LEVELS[0];
}

/** Fans needed to reach the next level, plus progress 0â€“100 through the current band. */
export function nextMilestone(fans: number): { level: FanLevel; next: FanLevel | null; remaining: number; progress: number } {
  const idx = FAN_LEVELS.findIndex((l) => fans >= l.min && fans <= l.max);
  const level = FAN_LEVELS[idx] ?? FAN_LEVELS[0];
  const next = FAN_LEVELS[idx + 1] ?? null;
  if (!next) return { level, next: null, remaining: 0, progress: 100 };
  const span = next.min - level.min;
  const progress = Math.round(((fans - level.min) / span) * 100);
  return { level, next, remaining: next.min - fans, progress: Math.min(100, Math.max(0, progress)) };
}

/* --------------------------- Reputation model ---------------------------- */

/** The ten contribution pillars, each scored 0â€“100. */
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

/** Weights sum to 1. Business growth is weighted highest (Golden Rule #7). */
export const REP_WEIGHTS: { key: keyof RepBreakdown; label: string; weight: number; accent: string }[] = [
  { key: "growth", label: "Business Growth", weight: 0.16, accent: "bg-analytics" },
  { key: "business", label: "Business Influence", weight: 0.14, accent: "bg-brand" },
  { key: "marketplace", label: "Marketplace", weight: 0.14, accent: "bg-market" },
  { key: "community", label: "Community", weight: 0.12, accent: "bg-community" },
  { key: "trust", label: "Trust", weight: 0.12, accent: "bg-brand" },
  { key: "reviews", label: "Reviews", weight: 0.08, accent: "bg-events" },
  { key: "learning", label: "Learning", weight: 0.08, accent: "bg-learn" },
  { key: "followers", label: "Followers", weight: 0.06, accent: "bg-msg" },
  { key: "events", label: "Events", weight: 0.06, accent: "bg-events" },
  { key: "ai", label: "AI Contribution", weight: 0.04, accent: "bg-ai" },
];

/** Overall reputation, 0â€“1000. */
export function reputationOf(b: RepBreakdown): number {
  const sum = REP_WEIGHTS.reduce((acc, w) => acc + w.weight * b[w.key], 0);
  return Math.round(sum * 10);
}

/* ------------------------------ Achievements ----------------------------- */

export type AchievementKey =
  | "topMentor"
  | "topSeller"
  | "topManufacturer"
  | "topCommunity"
  | "topStartup"
  | "topInvestor"
  | "topContributor"
  | "topTeacher"
  | "topExporter"
  | "topInnovator";

export const ACHIEVEMENTS: Record<AchievementKey, { label: string; icon: LucideIcon; cls: string }> = {
  topMentor: { label: "Top Mentor", icon: GraduationCap, cls: "text-learn bg-learn/10" },
  topSeller: { label: "Top Seller", icon: Store, cls: "text-market bg-market/10" },
  topManufacturer: { label: "Top Manufacturer", icon: Factory, cls: "text-brand bg-brand/10" },
  topCommunity: { label: "Top Community Leader", icon: Users, cls: "text-community bg-community/10" },
  topStartup: { label: "Top Startup", icon: Rocket, cls: "text-ai bg-ai/10" },
  topInvestor: { label: "Top Investor", icon: Handshake, cls: "text-analytics bg-analytics/10" },
  topContributor: { label: "Top Contributor", icon: Award, cls: "text-brand bg-brand/10" },
  topTeacher: { label: "Top Teacher", icon: GraduationCap, cls: "text-learn bg-learn/10" },
  topExporter: { label: "Top Exporter", icon: Ship, cls: "text-events bg-events/10" },
  topInnovator: { label: "Top Innovator", icon: Lightbulb, cls: "text-gold bg-gold/10" },
};

/* -------------------------------- Scopes (person tags only) -------------- */
/* Kept as tags on each leader for the person detail view â€” not as board filters. */

export type Scope =
  | "global"
  | "verified"
  | "manufacturers"
  | "suppliers"
  | "mentors"
  | "women"
  | "startups"
  | "msme"
  | "community"
  | "marketplace"
  | "learning"
  | "events";

export const SCOPE_LABELS: Record<Scope, { label: string; icon: LucideIcon; cls: string }> = {
  global: { label: "Global", icon: Crown, cls: "bg-gold/10 text-gold" },
  verified: { label: "Verified", icon: Award, cls: "bg-brand/10 text-brand" },
  manufacturers: { label: "Manufacturer", icon: Factory, cls: "bg-brand/10 text-brand" },
  suppliers: { label: "Supplier", icon: Store, cls: "bg-market/10 text-market" },
  mentors: { label: "Mentor", icon: GraduationCap, cls: "bg-learn/10 text-learn" },
  women: { label: "Women founder", icon: Users, cls: "bg-events/10 text-events" },
  startups: { label: "Startup", icon: Rocket, cls: "bg-ai/10 text-ai" },
  msme: { label: "MSME", icon: Handshake, cls: "bg-community/10 text-community" },
  community: { label: "Community", icon: Users, cls: "bg-community/10 text-community" },
  marketplace: { label: "Marketplace", icon: Store, cls: "bg-market/10 text-market" },
  learning: { label: "Learning", icon: GraduationCap, cls: "bg-learn/10 text-learn" },
  events: { label: "Events", icon: Ship, cls: "bg-events/10 text-events" },
};

/* --------------------------- How points are earned ----------------------- */

export type PointCategory = {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  accent: string;
  tint: string;
  actions: { label: string; points: string; hint?: string }[];
};

/** Transparent scoring guide shown below the single leaderboard. */
export const POINT_GUIDE: PointCategory[] = [
  {
    id: "posts",
    title: "Posts & feed",
    description: "Share updates, insights and wins with the network.",
    icon: Lightbulb,
    accent: "text-brand",
    tint: "bg-brand/10",
    actions: [
      { label: "Publish a business update", points: "+5", hint: "Once per post" },
      { label: "Post gets 10+ reactions", points: "+8", hint: "Engagement bonus" },
      { label: "Post gets meaningful comments", points: "+3 each", hint: "Up to +15 / day" },
      { label: "Share an achievement", points: "+12", hint: "Verified milestones score higher" },
    ],
  },
  {
    id: "community",
    title: "Community activity",
    description: "Stay active in groups â€” answers and help beat empty likes.",
    icon: Users,
    accent: "text-community",
    tint: "bg-community/10",
    actions: [
      { label: "Join a community", points: "+4" },
      { label: "Answer a question helpfully", points: "+10", hint: "Marked useful by OP" },
      { label: "Daily active participation", points: "+6", hint: "Post or reply in a community" },
      { label: "Moderate / host a discussion", points: "+15" },
    ],
  },
  {
    id: "marketplace",
    title: "Marketplace",
    description: "Trade activity builds real reputation â€” not vanity metrics.",
    icon: Store,
    accent: "text-market",
    tint: "bg-market/10",
    actions: [
      { label: "List a product or service", points: "+8" },
      { label: "Respond to an RFQ with a quote", points: "+12" },
      { label: "Complete a verified order", points: "+25", hint: "Buyer confirms delivery" },
      { label: "Receive a 4â˜…+ review", points: "+10" },
    ],
  },
  {
    id: "directory",
    title: "Business directory",
    description: "A complete, verified business profile earns trust points.",
    icon: Factory,
    accent: "text-analytics",
    tint: "bg-analytics/10",
    actions: [
      { label: "Claim & complete your business page", points: "+20" },
      { label: "Get GST / MSME verified", points: "+30", hint: "Trust unlock" },
      { label: "Add catalogue photos & certifications", points: "+8" },
      { label: "Profile viewed by 50 unique buyers", points: "+5", hint: "Weekly" },
    ],
  },
  {
    id: "learning",
    title: "Learning & events",
    description: "Courses, mentorship and live events grow your standing.",
    icon: GraduationCap,
    accent: "text-learn",
    tint: "bg-learn/10",
    actions: [
      { label: "Complete a course lesson", points: "+4" },
      { label: "Finish a full course", points: "+30" },
      { label: "Register for an event", points: "+6" },
      { label: "Attend a live event / webinar", points: "+15", hint: "Check-in required" },
      { label: "Host or mentor a session", points: "+40" },
    ],
  },
];


/* -------------------------------- Leaders -------------------------------- */

export type Leader = {
  id: string;
  name: string;
  role: string;
  company: string;
  city: string;
  state: string;
  industry: string;
  verified: boolean;
  trust: number;
  trustLevel: TrustLevel;
  subscription: "Free" | "Growth" | "Pro" | "Enterprise";
  /** Live score from trust + activity (posts, products, reviews, followers). */
  fans: number;
  /** Net change when period snapshots exist; otherwise 0 (never invent). */
  fanTrend: number;
  /** Rank movement when snapshots exist; otherwise 0 (never invent). */
  move: number;
  breakdown: RepBreakdown;
  achievements: AchievementKey[];
  posts: number;
  reviews: number;
  products: number;
  scopes: Scope[];
  /** Real profile photo from Supabase — never a local mock. */
  avatarUrl?: string;
  handle?: string;
};

export type RankedLeader = Leader & { rank: number; reputation: number };

export type LeaderboardFetchResult = {
  leaders: Leader[];
  error?: string;
};

function clamp100(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function trustLevelOf(score: number): TrustLevel {
  if (score >= 90) return 5;
  if (score >= 75) return 4;
  if (score >= 55) return 3;
  if (score >= 30) return 2;
  return 1;
}

function scopesFrom(p: {
  verified: boolean;
  products: number;
  company: string;
  role: string;
}): Scope[] {
  const s: Scope[] = [];
  if (p.verified) s.push("verified");
  if (p.products > 0) s.push("marketplace", "suppliers");
  if (/manufactur|mill|factory/i.test(p.company + p.role)) s.push("manufacturers");
  if (/mentor|coach/i.test(p.role)) s.push("mentors", "learning");
  if (p.company) s.push("msme");
  return s.length ? s : ["global"];
}

function achievementsFrom(p: {
  verified: boolean;
  products: number;
  posts: number;
  reviews: number;
  trust: number;
}): AchievementKey[] {
  const a: AchievementKey[] = [];
  if (p.products >= 5) a.push("topSeller");
  if (p.reviews >= 3) a.push("topContributor");
  if (p.posts >= 10) a.push("topInnovator");
  if (p.verified && p.trust >= 80) a.push("topExporter");
  return a;
}

/** Build reputation pillars from real profile + activity counts only. */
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
      (input.verified ? 40 : 10) + Math.min(50, input.products * 8) + (input.hasCompany ? 10 : 0),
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

export type LeaderActivity = {
  id: string;
  name: string;
  role: string;
  company: string;
  city: string;
  verified: boolean;
  trust: number;
  posts: number;
  /** Sum of like_count on the member's posts (live engagement). */
  postLikes?: number;
  products: number;
  reviews: number;
  communities: number;
  events: number;
  courses: number;
  followers: number;
  avatarUrl?: string;
  handle?: string;
};

export function leaderFromActivity(p: LeaderActivity): Leader {
  const trust = clamp100(p.trust);
  const postLikes = Math.max(0, p.postLikes ?? 0);
  const breakdown = {
    trust,
    business: clamp100((p.verified ? 45 : 15) + Math.min(45, p.products * 8) + (p.company ? 10 : 0)),
    growth: clamp100(p.posts * 5 + p.products * 6 + Math.min(20, postLikes)),
    marketplace: clamp100(p.products * 12 + p.reviews * 10),
    community: clamp100(p.communities * 15 + p.posts * 2),
    reviews: clamp100(p.reviews * 18),
    learning: clamp100(p.courses * 20),
    followers: clamp100(p.followers * 5),
    events: clamp100(p.events * 12),
    ai: 0,
  } satisfies RepBreakdown;

  // Live composite score — only real activity counts, never seeded mock deltas.
  const fans = Math.max(
    0,
    trust * 12 +
      p.posts * 8 +
      postLikes * 2 +
      p.products * 15 +
      p.reviews * 20 +
      p.followers * 10 +
      p.communities * 6 +
      p.courses * 8 +
      p.events * 5,
  );

  return {
    id: p.id,
    name: p.name.trim() || "Member",
    role: p.role.trim() || "Member",
    company: p.company.trim() || "—",
    city: p.city.trim() || "—",
    state: "",
    industry: p.company.trim() ? "Business" : "—",
    verified: p.verified,
    trust,
    trustLevel: trustLevelOf(trust),
    subscription: "Free",
    fans,
    fanTrend: 0,
    move: 0,
    breakdown,
    achievements: achievementsFrom({
      verified: p.verified,
      products: p.products,
      posts: p.posts,
      reviews: p.reviews,
      trust,
    }),
    posts: p.posts,
    reviews: p.reviews,
    products: p.products,
    scopes: scopesFrom({
      verified: p.verified,
      products: p.products,
      company: p.company,
      role: p.role,
    }),
    avatarUrl: p.avatarUrl,
    handle: p.handle,
  };
}

/** Rank a list of leaders (real data). Search by name / company / city / handle. */
export function rankLeaders(leaders: Leader[], query = ""): RankedLeader[] {
  const q = query.trim().toLowerCase();
  return leaders
    .filter(
      (l) =>
        !q ||
        l.name.toLowerCase().includes(q) ||
        l.company.toLowerCase().includes(q) ||
        l.industry.toLowerCase().includes(q) ||
        l.city.toLowerCase().includes(q) ||
        (l.handle || "").toLowerCase().includes(q) ||
        l.id.toLowerCase().includes(q),
    )
    .map((l) => ({ ...l, reputation: reputationOf(l.breakdown) }))
    .sort((a, b) => b.reputation - a.reputation || b.trust - a.trust || b.fans - a.fans)
    .map((l, i) => ({ ...l, rank: i + 1 }));
}

function countBy(rows: { [k: string]: unknown }[] | null | undefined, key: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows ?? []) {
    const id = String(r[key] ?? "");
    if (!id) continue;
    m.set(id, (m.get(id) ?? 0) + 1);
  }
  return m;
}

/**
 * Fetch live leaderboard from Supabase only.
 * No local seeds, no mock people, no offline demo rows.
 */
export async function fetchLeaderboardFromSupabase(): Promise<LeaderboardFetchResult> {
  const { supabase } = await import("@/lib/supabase/client");
  if (!supabase) {
    return { leaders: [], error: "Cloud not connected. Configure Supabase to load live rankings." };
  }

  const { data: profiles, error } = await supabase
    .from("profiles")
    .select("id, name, handle, role, company, city, verified, trust_score, avatar_url")
    .not("name", "is", null)
    .order("trust_score", { ascending: false })
    .limit(150);

  if (error) {
    return { leaders: [], error: error.message || "Could not load profiles." };
  }

  // Real profile rows only — drop blank / whitespace names (no seeded cast)
  const realProfiles = (profiles ?? []).filter((p) => String(p.name ?? "").trim().length > 0);

  if (!realProfiles.length) {
    return { leaders: [] };
  }

  const ids = realProfiles.map((p) => String(p.id));

  const [postsRes, bizRes, followsRes, enrollRes, eventRes, memberRes] = await Promise.all([
    supabase.from("posts").select("author_id, like_count").in("author_id", ids),
    supabase.from("businesses").select("owner_id, review_count, id").in("owner_id", ids),
    supabase.from("follows").select("following_id").in("following_id", ids),
    supabase.from("enrollments").select("user_id").in("user_id", ids),
    supabase.from("event_registrations").select("user_id").in("user_id", ids),
    supabase.from("community_members").select("user_id").in("user_id", ids),
  ]);

  const postCount = new Map<string, number>();
  const postLikes = new Map<string, number>();
  for (const row of (postsRes.data ?? []) as { author_id: string; like_count?: number }[]) {
    const id = String(row.author_id ?? "");
    if (!id) continue;
    postCount.set(id, (postCount.get(id) ?? 0) + 1);
    postLikes.set(id, (postLikes.get(id) ?? 0) + (Number(row.like_count) || 0));
  }

  const followCount = countBy(followsRes.data as { following_id: string }[] | null, "following_id");
  const enrollCount = countBy(enrollRes.data as { user_id: string }[] | null, "user_id");
  const eventCount = countBy(eventRes.data as { user_id: string }[] | null, "user_id");
  const communityCount = countBy(memberRes.data as { user_id: string }[] | null, "user_id");

  const productCount = new Map<string, number>();
  const reviewCount = new Map<string, number>();
  const bizIds = (bizRes.data ?? []).map((b) => String((b as { id: string }).id));
  const ownerByBiz = new Map(
    (bizRes.data ?? []).map((b) => [
      String((b as { id: string }).id),
      String((b as { owner_id: string }).owner_id),
    ]),
  );
  for (const b of bizRes.data ?? []) {
    const owner = String((b as { owner_id: string }).owner_id);
    if (!owner) continue;
    const reviews = Number((b as { review_count?: number }).review_count ?? 0) || 0;
    reviewCount.set(owner, (reviewCount.get(owner) ?? 0) + reviews);
  }
  if (bizIds.length) {
    const withSoft = await supabase
      .from("products")
      .select("business_id")
      .in("business_id", bizIds)
      .is("deleted_at", null);
    const prods =
      withSoft.error != null
        ? (await supabase.from("products").select("business_id").in("business_id", bizIds)).data
        : withSoft.data;
    for (const p of prods ?? []) {
      const owner = ownerByBiz.get(String((p as { business_id: string }).business_id));
      if (!owner) continue;
      productCount.set(owner, (productCount.get(owner) ?? 0) + 1);
    }
  }

  const leaders = realProfiles.map((p) => {
    const id = String(p.id);
    const avatar = typeof p.avatar_url === "string" ? p.avatar_url.trim() : "";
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

const LEADERBOARD_LIVE_TABLES = [
  "profiles",
  "posts",
  "follows",
  "businesses",
  "products",
  "community_members",
  "enrollments",
  "event_registrations",
] as const;

/**
 * Realtime refresh when ranking inputs change in Supabase.
 * Debounced so bursts of writes collapse into one refetch.
 */
export function subscribeToLeaderboard(onChange: () => void): () => void {
  // Dynamic import keeps this module usable without a client in SSR contexts
  let cancelled = false;
  let channel: { unsubscribe?: () => void } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const schedule = () => {
    if (cancelled) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      if (!cancelled) onChange();
    }, 400);
  };

  void (async () => {
    const { supabase } = await import("@/lib/supabase/client");
    if (!supabase || cancelled) return;

    const ch = supabase.channel(`leaderboard-live-${Date.now()}`);
    for (const table of LEADERBOARD_LIVE_TABLES) {
      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => schedule(),
      );
    }
    ch.subscribe();
    channel = ch;
  })();

  return () => {
    cancelled = true;
    if (timer) clearTimeout(timer);
    void (async () => {
      const { supabase } = await import("@/lib/supabase/client");
      if (supabase && channel) {
        try {
          await supabase.removeChannel(channel as Parameters<typeof supabase.removeChannel>[0]);
        } catch {
          /* channel already gone */
        }
      }
    })();
  };
}
