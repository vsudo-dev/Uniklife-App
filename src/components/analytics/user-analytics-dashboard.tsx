"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  ArrowRight,
  Building2,
  CalendarDays,
  Download,
  Eye,
  Heart,
  Loader2,
  MessageCircle,
  MessageSquare,
  Package,
  RefreshCw,
  Share2,
  Sparkles,
  ThumbsUp,
  TrendingUp,
  Users,
  Zap,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { CountUp } from "@/components/ui/count-up";
import {
  fetchUserAnalytics,
  subscribeUserAnalytics,
  type AnalyticsRange,
  type UserAnalyticsSnapshot,
} from "@/lib/user-analytics";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const RANGES: { days: AnalyticsRange; label: string }[] = [
  { days: 1, label: "Today" },
  { days: 7, label: "7D" },
  { days: 14, label: "14D" },
  { days: 30, label: "30D" },
  { days: 90, label: "90D" },
];

type ChartField = "views" | "engagement" | "posts";
type PanelTab = "overview" | "traffic" | "content" | "network" | "insights";

const SEV: Record<string, string> = {
  success: "bg-success/10 text-success border-success/20",
  warning: "bg-warning/10 text-warning border-warning/20",
  danger: "bg-danger/10 text-danger border-danger/20",
  info: "bg-brand/10 text-brand border-brand/20",
};

function MetricCard({
  label,
  value,
  hint,
  icon: Icon,
  delta,
}: {
  label: string;
  value: number | string;
  hint?: string;
  icon: LucideIcon;
  delta?: number | null;
}) {
  return (
    <div className="card p-3.5 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <span className="flex size-8 items-center justify-center rounded-xl bg-analytics/10 text-analytics">
          <Icon className="size-4" />
        </span>
        {typeof delta === "number" && (
          <span
            className={cn(
              "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
              delta >= 0 ? "bg-success/10 text-success" : "bg-danger/10 text-danger",
            )}
          >
            {delta >= 0 ? "+" : ""}
            {delta}%
          </span>
        )}
      </div>
      <p className="mt-2.5 text-xl font-extrabold tabular-nums tracking-tight sm:text-2xl">
        {typeof value === "number" ? <CountUp value={String(value)} /> : value}
      </p>
      <p className="mt-0.5 text-[11px] font-semibold text-ink-2">{label}</p>
      {hint && <p className="mt-0.5 text-[10px] leading-snug text-ink-3">{hint}</p>}
    </div>
  );
}

function SparkBars({
  data,
  field,
}: {
  data: UserAnalyticsSnapshot["daily"];
  field: ChartField;
}) {
  const vals = data.map((d) => d[field]);
  const max = Math.max(1, ...vals);
  const showLabels = data.length <= 16;
  return (
    <div className="flex h-28 items-end gap-1 sm:h-36 sm:gap-1.5">
      {data.map((d) => {
        const v = d[field];
        const h = Math.max(v > 0 ? 8 : 2, Math.round((v / max) * 100));
        return (
          <div
            key={d.day}
            className="group relative flex min-w-0 flex-1 flex-col items-center justify-end"
          >
            <div
              className="w-full max-w-[18px] rounded-t-md bg-gradient-to-t from-analytics/80 to-brand/70 transition group-hover:brightness-110"
              style={{ height: `${h}%` }}
              title={`${d.label}: ${v}`}
            />
            {showLabels && (
              <span className="mt-1 hidden text-[9px] text-ink-3 sm:block">
                {d.label.split(" ")[0]}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Real-time business analytics for the signed-in user.
 * Cloud data only — no mock or seeded metrics.
 */
export function UserAnalyticsDashboard({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  const authUser = useStore((s) => s.authUser);
  const [range, setRange] = useState<AnalyticsRange>(30);
  const [chart, setChart] = useState<ChartField>("views");
  const [tab, setTab] = useState<PanelTab>("overview");
  const [data, setData] = useState<UserAnalyticsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);

  const load = useCallback(async (days: AnalyticsRange, quiet = false) => {
    if (!quiet) setLoading(true);
    const res = await fetchUserAnalytics(days);
    if (res.error) setError(res.error);
    else setError(null);
    setData(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load(range);
  }, [range, load, authUser?.id]);

  useEffect(() => {
    if (!authUser?.id) return;
    let timer: number | undefined;
    const unsub = subscribeUserAnalytics(authUser.id, () => {
      setLive(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void load(range, true);
        setLive(false);
      }, 400);
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, [authUser?.id, range, load]);

  const tabs: { id: PanelTab; label: string }[] = useMemo(
    () =>
      compact
        ? [
            { id: "overview", label: "Overview" },
            { id: "insights", label: "Notes" },
          ]
        : [
            { id: "overview", label: "Overview" },
            { id: "traffic", label: "Traffic" },
            { id: "content", label: "Content" },
            { id: "network", label: "Network" },
            { id: "insights", label: "Insights" },
          ],
    [compact],
  );

  function exportCsv() {
    if (!data) {
      toast("Nothing to export yet", "info");
      return;
    }
    const lines: string[] = [
      "metric,value",
      `range_days,${data.rangeDays}`,
      `since,${data.since}`,
      `refreshed_at,${data.refreshedAt}`,
      `total_views,${data.totalViews}`,
      `unique_viewers,${data.uniqueViewers}`,
      `profile_views,${data.profileViews}`,
      `post_views,${data.postViews}`,
      `product_views,${data.productViews}`,
      `business_views,${data.businessViews}`,
      `views_delta_pct,${data.viewsDeltaPct ?? ""}`,
      `likes,${data.likes}`,
      `comments,${data.comments}`,
      `shares,${data.shares}`,
      `engagement,${data.engagement}`,
      `engagement_rate,${data.engagementRate ?? ""}`,
      `posts_in_range,${data.postsPublished}`,
      `posts_lifetime,${data.postsLifetime}`,
      `products,${data.products}`,
      `businesses_owned,${data.businessesOwned}`,
      `connections,${data.connections}`,
      `communities_joined,${data.communitiesJoined}`,
      `events_hosted,${data.eventsHosted}`,
      `events_going,${data.eventsGoing}`,
      `messages_sent,${data.messagesSent}`,
      `health_score,${data.healthScore}`,
      `health_label,${data.healthLabel}`,
      "",
      "day,views,posts,engagement",
      ...data.daily.map((d) => `${d.day},${d.views},${d.posts},${d.engagement}`),
      "",
      "top_post_id,score,likes,comments,shares,text",
      ...data.topPosts.map((p) =>
        [
          p.id,
          p.score,
          p.likes,
          p.comments,
          p.shares,
          `"${(p.text || "").replace(/"/g, '""').slice(0, 120)}"`,
        ].join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `unikbiz-analytics-${data.rangeDays}d-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Analytics exported (live data)", "success");
  }

  if (!authUser?.id) {
    return (
      <div className={cn("card p-6 text-center", className)}>
        <Eye className="mx-auto size-7 text-ink-3" />
        <p className="mt-2 text-sm font-bold">Sign in for analytics</p>
        <p className="mt-1 text-xs text-ink-3">
          Live traffic and engagement are private to your account.
        </p>
      </div>
    );
  }

  return (
    <div className={cn("space-y-4", className)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {!compact && (
            <>
              <h1 className="page-title text-xl sm:text-2xl">Analytics</h1>
              <p className="page-sub">
                Real activity only · self-views excluded · updates when someone views your content
              </p>
            </>
          )}
          {compact && (
            <div className="flex items-center gap-2">
              <Sparkles className="size-4 text-analytics" />
              <h3 className="text-[13px] font-bold">Profile analytics</h3>
              {live && (
                <span className="flex items-center gap-1 text-[10px] font-bold text-success">
                  <span className="size-1.5 animate-pulse rounded-full bg-success" /> Live
                </span>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-full border border-line bg-card p-0.5">
            {RANGES.map((r) => (
              <button
                key={r.days}
                type="button"
                onClick={() => setRange(r.days)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-[12px] font-semibold transition",
                  range === r.days ? "bg-ink text-bg" : "text-ink-2 hover:text-ink",
                )}
              >
                {r.label}
              </button>
            ))}
          </div>
          {!compact && data && (
            <button
              type="button"
              className={btn("outline", "sm")}
              onClick={exportCsv}
              title="Export CSV of live metrics"
            >
              <Download className="size-3.5" /> Export
            </button>
          )}
          <button
            type="button"
            className={btn("soft", "sm")}
            onClick={() => void load(range)}
            disabled={loading}
            aria-label="Refresh"
          >
            {loading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Section tabs */}
      <div className="flex gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold transition",
              tab === t.id
                ? "bg-analytics text-white shadow-soft"
                : "bg-card-2 text-ink-2 hover:text-ink",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-danger/25 bg-danger/5 px-3 py-2 text-[12px] text-danger">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="flex justify-center py-16 text-ink-3">
          <Loader2 className="size-6 animate-spin" />
        </div>
      ) : data ? (
        <>
          {/* Empty-activity banner when account has zero real signal */}
          {data.totalViews === 0 &&
            data.postsPublished === 0 &&
            data.engagement === 0 &&
            data.products === 0 && (
              <div className="card border-brand/20 bg-gradient-to-br from-brand/8 via-card to-analytics/8 p-4">
                <p className="text-sm font-bold">No activity in this range yet</p>
                <p className="mt-1 text-[12px] leading-relaxed text-ink-3">
                  Numbers stay at zero until real people view your profile or you publish. Nothing
                  here is sample data.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href="/home" className={btn("primary", "sm")}>
                    Share a post
                  </Link>
                  <Link href="/businesses" className={btn("soft", "sm")}>
                    Business profiles
                  </Link>
                  <Link href="/explore" className={btn("outline", "sm")}>
                    Grow network
                  </Link>
                </div>
              </div>
            )}

          {/* Health strip — always visible */}
          <div className="card flex flex-wrap items-center gap-4 bg-gradient-to-br from-analytics/10 via-transparent to-brand/8 p-4">
            <div className="flex size-14 flex-col items-center justify-center rounded-2xl bg-card shadow-soft ring-1 ring-line">
              <span className="text-lg font-extrabold tabular-nums text-analytics">
                {data.healthScore}
              </span>
              <span className="text-[9px] font-bold tracking-wide text-ink-3 uppercase">
                Score
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold">
                Account health: <span className="text-analytics">{data.healthLabel}</span>
              </p>
              <p className="mt-0.5 text-[12px] text-ink-3">
                {data.totalViews} views · {data.engagement} engagements · {data.postsPublished}{" "}
                posts in range
                {data.refreshedAt && (
                  <span>
                    {" "}
                    · updated {new Date(data.refreshedAt).toLocaleTimeString()}
                  </span>
                )}
              </p>
            </div>
            {!compact && live && (
              <span className="flex items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-[11px] font-bold text-success">
                <span className="size-1.5 animate-pulse rounded-full bg-success" /> Realtime
              </span>
            )}
          </div>

          {(tab === "overview" || tab === "traffic") && (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
                <MetricCard
                  label="Total views"
                  value={data.totalViews}
                  hint={`${data.uniqueViewers} unique`}
                  icon={Eye}
                  delta={data.viewsDeltaPct}
                />
                <MetricCard
                  label="Profile views"
                  value={data.profileViews}
                  hint="People who opened your profile"
                  icon={Users}
                />
                <MetricCard
                  label="Post engagement"
                  value={data.engagement}
                  hint={`${data.likes} likes · ${data.comments} comments · ${data.shares} shares`}
                  icon={ThumbsUp}
                  delta={data.engagementDeltaPct}
                />
                <MetricCard
                  label="Posts published"
                  value={data.postsPublished}
                  hint={`${data.postsLifetime} lifetime · ${data.products} products`}
                  icon={TrendingUp}
                />
              </div>

              {!compact && (
                <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
                  <MetricCard label="Post views" value={data.postViews} icon={Activity} />
                  <MetricCard label="Product views" value={data.productViews} icon={Package} />
                  <MetricCard label="Business views" value={data.businessViews} icon={Building2} />
                  <MetricCard
                    label="Eng. / view"
                    value={data.engagementRate != null ? `${data.engagementRate}%` : "—"}
                    hint="Interactions ÷ views"
                    icon={Zap}
                  />
                </div>
              )}

              <div className="card p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold">
                      {chart === "views"
                        ? "Views over time"
                        : chart === "engagement"
                          ? "Engagement over time"
                          : "Posts over time"}
                    </p>
                    <p className="text-[11px] text-ink-3">
                      Daily series · real cloud data only
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-full border border-line bg-card-2/60 p-0.5">
                      {(
                        [
                          { id: "views" as const, label: "Views" },
                          { id: "engagement" as const, label: "Engage" },
                          { id: "posts" as const, label: "Posts" },
                        ] as const
                      ).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => setChart(c.id)}
                          className={cn(
                            "rounded-full px-2.5 py-1 text-[11px] font-semibold transition",
                            chart === c.id
                              ? "bg-card text-ink shadow-soft"
                              : "text-ink-3 hover:text-ink",
                          )}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                    <span className="text-[11px] font-semibold text-ink-3">
                      Peak {Math.max(0, ...data.daily.map((d) => d[chart]))}
                    </span>
                  </div>
                </div>
                {data.daily.every((d) => d[chart] === 0) ? (
                  <p className="py-8 text-center text-[13px] text-ink-3">
                    No {chart} in this range yet.
                  </p>
                ) : (
                  <SparkBars data={data.daily} field={chart} />
                )}
              </div>
            </>
          )}

          {tab === "overview" && !compact && (
            <div className="grid gap-3 lg:grid-cols-2">
              <TrafficMix data={data} />
              <TopPostsList data={data} />
            </div>
          )}

          {tab === "traffic" && !compact && (
            <div className="grid gap-3 lg:grid-cols-2">
              <TrafficMix data={data} />
              <TopBusinessesList data={data} />
            </div>
          )}

          {tab === "content" && !compact && (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <MetricCard label="Likes" value={data.likes} icon={Heart} />
                <MetricCard label="Comments" value={data.comments} icon={MessageSquare} />
                <MetricCard label="Shares" value={data.shares} icon={Share2} />
                <MetricCard
                  label="All-time posts"
                  value={data.postsLifetime}
                  hint={`${data.postsPublished} in range`}
                  icon={Activity}
                />
              </div>
              <TopPostsList data={data} full />
            </>
          )}

          {tab === "network" && !compact && (
            <>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                <MetricCard label="Connections" value={data.connections} icon={Users} />
                <MetricCard
                  label="Businesses owned"
                  value={data.businessesOwned}
                  icon={Building2}
                />
                <MetricCard label="Products" value={data.products} icon={Package} />
                <MetricCard
                  label="Communities"
                  value={data.communitiesJoined}
                  hint="Active memberships"
                  icon={Users}
                />
                <MetricCard
                  label="Events hosted"
                  value={data.eventsHosted}
                  icon={CalendarDays}
                />
                <MetricCard
                  label="Going to"
                  value={data.eventsGoing}
                  hint="Event RSVPs"
                  icon={CalendarDays}
                />
                <MetricCard
                  label="Messages sent"
                  value={data.messagesSent}
                  hint={`In last ${data.rangeDays}d`}
                  icon={MessageCircle}
                />
              </div>
              <TopBusinessesList data={data} />
            </>
          )}

          {(tab === "insights" || (tab === "overview" && compact)) && (
            <div>
              <div className="mb-2 flex items-center gap-2">
                <Sparkles className="size-4 text-ai" />
                <h3 className="text-sm font-bold">Analyst notes</h3>
              </div>
              <div
                className={cn(
                  "grid gap-2.5",
                  compact ? "sm:grid-cols-1" : "sm:grid-cols-2",
                )}
              >
                {data.insights.map((ins) => (
                  <div
                    key={ins.title + ins.kind}
                    className={cn("card border p-3.5", SEV[ins.severity] || SEV.info)}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[10px] font-bold tracking-wide uppercase opacity-80">
                        {ins.kind}
                      </p>
                      {ins.metric && (
                        <span className="rounded-md bg-card/80 px-1.5 py-0.5 text-[11px] font-extrabold tabular-nums">
                          {ins.metric}
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[13px] font-bold text-ink">{ins.title}</p>
                    <p className="mt-1 text-[12px] leading-relaxed text-ink-2">{ins.body}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "overview" && compact && (
            <div className="grid gap-3">
              <TrafficMix data={data} />
              <TopPostsList data={data} />
            </div>
          )}

          {compact && (
            <Link href="/analytics" className={btn("soft", "sm", "w-full")}>
              Open full analytics <ArrowRight className="size-3.5" />
            </Link>
          )}
        </>
      ) : null}
    </div>
  );
}

function TrafficMix({ data }: { data: UserAnalyticsSnapshot }) {
  return (
    <div className="card p-4">
      <p className="text-sm font-bold">Traffic mix</p>
      <p className="mb-3 text-[11px] text-ink-3">Where people spend attention</p>
      {data.viewsByKind.length === 0 ? (
        <p className="py-6 text-center text-[12px] text-ink-3">No traffic breakdown yet</p>
      ) : (
        <div className="space-y-2.5">
          {data.viewsByKind.map((row) => {
            const pct = data.totalViews
              ? Math.round((row.count / data.totalViews) * 100)
              : 0;
            return (
              <div key={row.kind}>
                <div className="flex justify-between text-[12px]">
                  <span className="font-medium text-ink-2">{row.kind}</span>
                  <span className="font-semibold tabular-nums text-ink-3">
                    {row.count} · {pct}%
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-card-2">
                  <div
                    className="h-full rounded-full bg-analytics"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TopPostsList({
  data,
  full,
}: {
  data: UserAnalyticsSnapshot;
  full?: boolean;
}) {
  const posts = full ? data.topPosts : data.topPosts.slice(0, 5);
  return (
    <div className="card p-4">
      <p className="text-sm font-bold">Top posts</p>
      <p className="mb-3 text-[11px] text-ink-3">Score = likes + 2×comments + 3×shares</p>
      {posts.length === 0 ? (
        <p className="py-6 text-center text-[12px] text-ink-3">No posts yet</p>
      ) : (
        <ul className="space-y-2.5">
          {posts.map((p, i) => (
            <li
              key={p.id}
              className="flex gap-2.5 border-b border-line pb-2.5 last:border-0 last:pb-0"
            >
              <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-card-2 text-[11px] font-bold text-ink-3">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/post/${p.id}`}
                  className="line-clamp-2 text-[12px] font-medium text-ink hover:text-brand"
                >
                  {p.text || "Untitled post"}
                </Link>
                <p className="mt-0.5 flex flex-wrap gap-x-2 text-[10px] text-ink-3">
                  <span className="inline-flex items-center gap-0.5">
                    <ThumbsUp className="size-2.5" /> {p.likes}
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <MessageSquare className="size-2.5" /> {p.comments}
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <Share2 className="size-2.5" /> {p.shares}
                  </span>
                  <span className="font-bold text-analytics">score {p.score}</span>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TopBusinessesList({ data }: { data: UserAnalyticsSnapshot }) {
  return (
    <div className="card p-4">
      <p className="text-sm font-bold">Your businesses</p>
      <p className="mb-3 text-[11px] text-ink-3">Page views in this range (by business)</p>
      {data.topBusinesses.length === 0 ? (
        <p className="py-6 text-center text-[12px] text-ink-3">
          No business profiles yet.{" "}
          <Link href="/businesses/new" className="font-semibold text-brand">
            Create one
          </Link>
        </p>
      ) : (
        <ul className="space-y-2.5">
          {data.topBusinesses.map((b) => (
            <li
              key={b.id}
              className="flex items-center justify-between gap-3 border-b border-line pb-2.5 last:border-0 last:pb-0"
            >
              <div className="min-w-0">
                <Link
                  href={`/business/${encodeURIComponent(b.slug)}`}
                  className="block truncate text-[13px] font-bold hover:text-brand"
                >
                  {b.name}
                </Link>
                <p className="truncate text-[11px] text-ink-3">
                  {[b.category, b.city].filter(Boolean).join(" · ") || "Business"}
                </p>
              </div>
              <span className="shrink-0 tabular-nums text-[13px] font-extrabold text-analytics">
                {b.views}
                <span className="ml-1 text-[10px] font-semibold text-ink-3">views</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
