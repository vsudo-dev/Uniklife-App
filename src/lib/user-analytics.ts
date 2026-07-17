"use client";

import { supabase } from "@/lib/supabase/client";

export type AnalyticsRange = 1 | 7 | 14 | 30 | 90;

export type DailyPoint = {
  day: string;
  label: string;
  views: number;
  posts: number;
  engagement: number;
};

export type TopPostStat = {
  id: string;
  text: string;
  likes: number;
  comments: number;
  shares: number;
  score: number;
  createdAt: string;
};

export type TopBusinessStat = {
  id: string;
  name: string;
  slug: string;
  views: number;
  city: string;
  category: string;
};

export type AnalystInsight = {
  kind: "What happened" | "Why it matters" | "What next";
  title: string;
  body: string;
  severity: "info" | "success" | "warning" | "danger";
  metric?: string;
};

export type UserAnalyticsSnapshot = {
  rangeDays: AnalyticsRange;
  since: string;
  refreshedAt: string;
  /** Traffic */
  profileViews: number;
  businessViews: number;
  postViews: number;
  productViews: number;
  totalViews: number;
  uniqueViewers: number;
  viewsPrevPeriod: number;
  viewsDeltaPct: number | null;
  /** Content */
  postsPublished: number;
  postsLifetime: number;
  likes: number;
  comments: number;
  shares: number;
  engagement: number;
  engagementRate: number | null;
  engagementPrev: number;
  engagementDeltaPct: number | null;
  /** Network & catalogue */
  connections: number;
  products: number;
  businessesOwned: number;
  communitiesJoined: number;
  eventsHosted: number;
  eventsGoing: number;
  messagesSent: number;
  /** Series */
  daily: DailyPoint[];
  viewsByKind: { kind: string; count: number }[];
  topPosts: TopPostStat[];
  topBusinesses: TopBusinessStat[];
  /** Analyst write-ups */
  insights: AnalystInsight[];
  healthScore: number;
  healthLabel: string;
};

type Row = Record<string, unknown>;
const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

function sessionViewerKey(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    const k = "ub_vid";
    let v = localStorage.getItem(k);
    if (!v) {
      v =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `v_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      localStorage.setItem(k, v);
    }
    return v;
  } catch {
    return `v_${Date.now()}`;
  }
}

function dayKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function dayLabel(isoDay: string): string {
  const d = new Date(`${isoDay}T12:00:00Z`);
  return d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}

function emptySeries(days: number): DailyPoint[] {
  const out: DailyPoint[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = dayKey(d);
    out.push({ day: key, label: dayLabel(key), views: 0, posts: 0, engagement: 0 });
  }
  return out;
}

function deltaPct(current: number, prev: number): number | null {
  if (prev === 0) return current > 0 ? 100 : null;
  return Math.round(((current - prev) / prev) * 100);
}

/** Record a content view (client hourly dedupe + self-view exclusion). */
export async function trackContentView(input: {
  kind: "profile" | "business" | "post" | "product";
  subjectId: string;
  ownerId: string;
  meta?: Record<string, unknown>;
}): Promise<void> {
  if (!supabase || !input.subjectId || !input.ownerId) return;
  try {
    const { data: auth } = await supabase.auth.getUser();
    const viewerId = auth.user?.id ?? null;
    if (viewerId && viewerId === input.ownerId) return;

    if (typeof window !== "undefined") {
      const hour = new Date().toISOString().slice(0, 13);
      const key = `ub_view_${input.kind}_${input.subjectId}_${hour}`;
      try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, "1");
      } catch {
        /* private mode */
      }
    }

    await supabase.from("content_views").insert({
      kind: input.kind,
      subject_id: input.subjectId,
      owner_id: input.ownerId,
      viewer_id: viewerId,
      viewer_key: viewerId ? null : sessionViewerKey(),
      meta: input.meta ?? {},
    });
  } catch {
    /* ignore offline */
  }
}

function buildInsights(
  snap: Omit<UserAnalyticsSnapshot, "insights" | "healthScore" | "healthLabel">,
): {
  insights: AnalystInsight[];
  healthScore: number;
  healthLabel: string;
} {
  const insights: AnalystInsight[] = [];
  let score = 35;

  if (snap.totalViews > 0) {
    score += Math.min(20, Math.round(Math.log10(snap.totalViews + 1) * 10));
    const delta = snap.viewsDeltaPct;
    if (delta != null && delta >= 15) {
      insights.push({
        kind: "What happened",
        title: `Traffic up ${delta}% vs prior period`,
        body: `You earned ${snap.totalViews} views in the last ${snap.rangeDays} day${snap.rangeDays === 1 ? "" : "s"} (${snap.uniqueViewers} unique). Profile ${snap.profileViews} · posts ${snap.postViews} · products ${snap.productViews}.`,
        severity: "success",
        metric: `+${delta}%`,
      });
    } else if (delta != null && delta <= -15) {
      insights.push({
        kind: "Why it matters",
        title: `Views down ${Math.abs(delta)}%`,
        body: "Fewer people are discovering you. Fresh posts and complete product listings usually reverse this within a week.",
        severity: "warning",
        metric: `${delta}%`,
      });
    } else {
      insights.push({
        kind: "What happened",
        title: `${snap.totalViews} views in ${snap.rangeDays}d`,
        body: `${snap.uniqueViewers} unique visitor${snap.uniqueViewers === 1 ? "" : "s"}. Mix: ${snap.profileViews} profile · ${snap.postViews} post · ${snap.productViews} product · ${snap.businessViews} business.`,
        severity: "info",
        metric: String(snap.totalViews),
      });
    }
  } else {
    insights.push({
      kind: "What next",
      title: "No external views yet",
      body: "Share your profile link or a post. Views appear when others open your content (self-views are excluded).",
      severity: "info",
    });
  }

  if (snap.postsPublished > 0) {
    score += Math.min(15, snap.postsPublished * 3);
    const engPerPost = snap.engagement / Math.max(1, snap.postsPublished);
    if (engPerPost >= 5) {
      score += 10;
      insights.push({
        kind: "What happened",
        title: "Strong post engagement",
        body: `Across ${snap.postsPublished} post${snap.postsPublished === 1 ? "" : "s"} you collected ${snap.likes} likes, ${snap.comments} comments, ${snap.shares} shares (~${engPerPost.toFixed(1)} interactions/post).`,
        severity: "success",
        metric: `${engPerPost.toFixed(1)}/post`,
      });
    } else if (snap.engagement === 0) {
      insights.push({
        kind: "What next",
        title: "Posts need a stronger hook",
        body: "You published but engagement is flat. Try a poll, a clear offer, or a photo update — first 2 lines matter most.",
        severity: "warning",
      });
    } else {
      insights.push({
        kind: "Why it matters",
        title: "Engagement is warming up",
        body: `${snap.engagement} total interactions on ${snap.postsPublished} posts. Consistency beats virality — aim for 3 posts / week.`,
        severity: "info",
        metric: String(snap.engagement),
      });
    }
  } else {
    insights.push({
      kind: "What next",
      title: "Publish to unlock reach",
      body: "Accounts that post weekly get more profile and product views. Start with one update about what you sell.",
      severity: "warning",
    });
  }

  if (snap.products === 0) {
    insights.push({
      kind: "What next",
      title: "Empty catalogue = missed buyers",
      body: "Search and marketplace discovery rank sellers with live listings higher. Add at least 3 products with prices.",
      severity: "warning",
    });
  } else {
    score += Math.min(12, snap.products * 2);
    if (snap.productViews === 0 && snap.products > 0) {
      insights.push({
        kind: "Why it matters",
        title: "Listings not getting opened",
        body: `You have ${snap.products} product${snap.products === 1 ? "" : "s"} but 0 product page views. Share a product link in a post or community.`,
        severity: "warning",
      });
    }
  }

  if (snap.businessesOwned > 0) {
    score += Math.min(8, snap.businessesOwned * 3);
    if (snap.businessViews === 0) {
      insights.push({
        kind: "What next",
        title: "Business page needs traffic",
        body: `You own ${snap.businessesOwned} business profile${snap.businessesOwned === 1 ? "" : "s"} with no page views in this range. Share the public business URL from Directory.`,
        severity: "info",
      });
    }
  }

  if (snap.connections >= 10) {
    score += 8;
    insights.push({
      kind: "What happened",
      title: `${snap.connections} connections in network`,
      body: "Your graph is large enough for organic distribution. Tag partners or share wins to compound reach.",
      severity: "success",
    });
  } else if (snap.connections < 3) {
    insights.push({
      kind: "What next",
      title: "Grow your first 10 connections",
      body: "Connect with suppliers, buyers, and peers in your city. Early network density lifts every post.",
      severity: "info",
    });
  }

  if (snap.topPosts[0] && snap.topPosts[0].score > 0) {
    const t = snap.topPosts[0];
    const preview = t.text.slice(0, 80) + (t.text.length > 80 ? "…" : "");
    insights.push({
      kind: "What happened",
      title: "Top performing post",
      body: `"${preview || "Untitled"}" — ${t.likes} likes · ${t.comments} comments · ${t.shares} shares. Double down on this format.`,
      severity: "success",
      metric: String(t.score),
    });
  }

  if (snap.eventsHosted > 0) {
    score += 5;
    insights.push({
      kind: "What happened",
      title: `${snap.eventsHosted} event${snap.eventsHosted === 1 ? "" : "s"} hosted`,
      body: "Hosting builds authority. Follow up with attendees in Messages after each event.",
      severity: "success",
    });
  }

  score = Math.min(99, Math.max(12, score));
  const healthLabel =
    score >= 75 ? "Strong" : score >= 55 ? "Healthy" : score >= 35 ? "Building" : "Early";

  const ordered = insights.slice(0, 8);
  if (ordered.length === 0) {
    ordered.push({
      kind: "What next",
      title: "Dashboard is live",
      body: "As people view your profile and you post, this panel fills with real analyst notes — never sample data.",
      severity: "info",
    });
  }

  return { insights: ordered, healthScore: score, healthLabel };
}

/** Aggregate real metrics for the signed-in user over a date range. */
export async function fetchUserAnalytics(
  rangeDays: AnalyticsRange = 30,
): Promise<{ data: UserAnalyticsSnapshot | null; error?: string }> {
  if (!supabase) return { data: null, error: "Supabase not configured" };

  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { data: null, error: "Sign in to view analytics" };

  const now = new Date();
  const since = new Date(now);
  since.setDate(since.getDate() - (rangeDays - 1));
  since.setHours(0, 0, 0, 0);
  const sinceIso = since.toISOString();

  const prevStart = new Date(since);
  prevStart.setDate(prevStart.getDate() - rangeDays);

  try {
    const [
      viewsRes,
      prevViewsRes,
      postsRes,
      connRes,
      bizRes,
      communityMemRes,
      eventsHostedRes,
      eventsGoingRes,
    ] = await Promise.all([
      supabase
        .from("content_views")
        .select("id, kind, subject_id, viewer_id, viewer_key, created_at")
        .eq("owner_id", uid)
        .gte("created_at", sinceIso)
        .order("created_at", { ascending: true })
        .limit(8000),
      supabase
        .from("content_views")
        .select("id", { count: "exact", head: true })
        .eq("owner_id", uid)
        .gte("created_at", prevStart.toISOString())
        .lt("created_at", sinceIso),
      supabase
        .from("posts")
        .select("id, text, like_count, comment_count, share_count, created_at, kind")
        .eq("author_id", uid)
        .order("created_at", { ascending: false })
        .limit(300),
      supabase
        .from("connections")
        .select("id", { count: "exact", head: true })
        .or(`requester_id.eq.${uid},addressee_id.eq.${uid}`)
        .eq("state", "connected"),
      supabase
        .from("businesses")
        .select("id, name, slug, city, category, industry")
        .eq("owner_id", uid)
        .neq("status", "deleted"),
      supabase
        .from("community_members")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid)
        .eq("status", "active"),
      supabase
        .from("events")
        .select("id", { count: "exact", head: true })
        .eq("host_id", uid)
        .is("deleted_at", null),
      supabase
        .from("event_registrations")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid)
        .eq("status", "going"),
    ]);

    // Product count via owned businesses
    const bizRows = (bizRes.error ? [] : (bizRes.data ?? [])) as Row[];
    const bizIds = bizRows.map((b) => s(b.id)).filter(Boolean);
    let productCount = 0;
    if (bizIds.length) {
      const { count, error } = await supabase
        .from("products")
        .select("id", { count: "exact", head: true })
        .in("business_id", bizIds);
      if (!error) productCount = count ?? 0;
      else {
        const soft = await supabase
          .from("products")
          .select("id", { count: "exact", head: true })
          .in("business_id", bizIds)
          .is("deleted_at", null);
        productCount = soft.count ?? 0;
      }
    }

    // Messages sent in range (optional table)
    let messagesSent = 0;
    try {
      const { count } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("sender_id", uid)
        .gte("created_at", sinceIso);
      messagesSent = count ?? 0;
    } catch {
      messagesSent = 0;
    }

    // Communities fallback if status column differs
    let communitiesJoined = communityMemRes.error ? 0 : (communityMemRes.count ?? 0);
    if (communityMemRes.error) {
      const alt = await supabase
        .from("community_members")
        .select("id", { count: "exact", head: true })
        .eq("user_id", uid);
      if (!alt.error) communitiesJoined = alt.count ?? 0;
    }

    let eventsHosted = eventsHostedRes.error ? 0 : (eventsHostedRes.count ?? 0);
    if (eventsHostedRes.error) {
      const alt = await supabase
        .from("events")
        .select("id", { count: "exact", head: true })
        .eq("host_id", uid);
      if (!alt.error) eventsHosted = alt.count ?? 0;
    }

    let eventsGoing = eventsGoingRes.error ? 0 : (eventsGoingRes.count ?? 0);

    const viewRows = viewsRes.error ? [] : ((viewsRes.data ?? []) as Row[]);
    const posts = postsRes.error ? [] : ((postsRes.data ?? []) as Row[]);

    let profileViews = 0;
    let businessViews = 0;
    let postViews = 0;
    let productViews = 0;
    const unique = new Set<string>();
    const dailyMap = new Map<string, DailyPoint>();
    for (const p of emptySeries(rangeDays)) dailyMap.set(p.day, { ...p });

    const bizViewById = new Map<string, number>();

    for (const r of viewRows) {
      const kind = s(r.kind);
      if (kind === "profile") profileViews++;
      else if (kind === "business") {
        businessViews++;
        const sid = s(r.subject_id);
        if (sid) bizViewById.set(sid, (bizViewById.get(sid) ?? 0) + 1);
      } else if (kind === "post") postViews++;
      else if (kind === "product") productViews++;
      const viewer = s(r.viewer_id) || s(r.viewer_key) || s(r.id);
      unique.add(viewer);
      const day = s(r.created_at).slice(0, 10);
      const bucket = dailyMap.get(day);
      if (bucket) bucket.views += 1;
    }

    const totalViews = profileViews + businessViews + postViews + productViews;
    const viewsPrevPeriod = prevViewsRes.error ? 0 : (prevViewsRes.count ?? 0);
    const viewsDeltaPct = deltaPct(totalViews, viewsPrevPeriod);

    let likes = 0;
    let comments = 0;
    let shares = 0;
    let postsInRange = 0;
    const postsLifetime = posts.length;

    // Prior-period engagement from posts created in prev window (approx from total counters on those posts)
    let engagementPrev = 0;

    for (const p of posts) {
      const created = s(p.created_at);
      const createdAt = created ? new Date(created) : null;
      const lc = n(p.like_count);
      const cc = n(p.comment_count);
      const sc = n(p.share_count);
      likes += lc;
      comments += cc;
      shares += sc;
      if (createdAt && createdAt >= since) {
        postsInRange++;
        const day = created.slice(0, 10);
        const bucket = dailyMap.get(day);
        if (bucket) {
          bucket.posts += 1;
          bucket.engagement += lc + cc + sc;
        }
      } else if (createdAt && createdAt >= prevStart && createdAt < since) {
        engagementPrev += lc + cc + sc;
      }
    }

    const engagement = likes + comments + shares;
    const engagementRate =
      totalViews > 0 ? Math.round((engagement / totalViews) * 1000) / 10 : null;
    const engagementDeltaPct = deltaPct(engagement, engagementPrev);

    const topPosts: TopPostStat[] = posts
      .map((p) => {
        const lc = n(p.like_count);
        const cc = n(p.comment_count);
        const sc = n(p.share_count);
        return {
          id: s(p.id),
          text: s(p.text).trim(),
          likes: lc,
          comments: cc,
          shares: sc,
          score: lc + cc * 2 + sc * 3,
          createdAt: s(p.created_at),
        };
      })
      .filter((p) => p.id)
      .sort((a, b) => b.score - a.score)
      .slice(0, 8);

    const topBusinesses: TopBusinessStat[] = bizRows
      .map((b) => {
        const id = s(b.id);
        return {
          id,
          name: s(b.name, "Business"),
          slug: s(b.slug) || id,
          views: bizViewById.get(id) ?? 0,
          city: s(b.city),
          category: s(b.industry) || s(b.category),
        };
      })
      .sort((a, b) => b.views - a.views)
      .slice(0, 6);

    const viewsByKind = [
      { kind: "Profile", count: profileViews },
      { kind: "Posts", count: postViews },
      { kind: "Products", count: productViews },
      { kind: "Business", count: businessViews },
    ].filter((x) => x.count > 0);

    const base: Omit<UserAnalyticsSnapshot, "insights" | "healthScore" | "healthLabel"> = {
      rangeDays,
      since: sinceIso,
      refreshedAt: new Date().toISOString(),
      profileViews,
      businessViews,
      postViews,
      productViews,
      totalViews,
      uniqueViewers: unique.size,
      viewsPrevPeriod,
      viewsDeltaPct,
      postsPublished: postsInRange,
      postsLifetime,
      likes,
      comments,
      shares,
      engagement,
      engagementRate,
      engagementPrev,
      engagementDeltaPct,
      connections: connRes.error ? 0 : (connRes.count ?? 0),
      products: productCount,
      businessesOwned: bizIds.length,
      communitiesJoined,
      eventsHosted,
      eventsGoing,
      messagesSent,
      daily: [...dailyMap.values()],
      viewsByKind,
      topPosts,
      topBusinesses,
    };

    const { insights, healthScore, healthLabel } = buildInsights(base);

    return {
      data: {
        ...base,
        insights,
        healthScore,
        healthLabel,
      },
    };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e.message : "Analytics failed" };
  }
}

/** Live subscription — refresh when content_views or posts change for the user. */
export function subscribeUserAnalytics(
  userId: string,
  onChange: () => void,
): () => void {
  if (!supabase || !userId) return () => {};
  const channel = supabase
    .channel(`user-analytics-${userId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "content_views",
        filter: `owner_id=eq.${userId}`,
      },
      () => onChange(),
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "posts",
        filter: `author_id=eq.${userId}`,
      },
      () => onChange(),
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "connections",
        filter: `requester_id=eq.${userId}`,
      },
      () => onChange(),
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "connections",
        filter: `addressee_id=eq.${userId}`,
      },
      () => onChange(),
    )
    .subscribe();

  return () => {
    void supabase?.removeChannel(channel);
  };
}
