"use client";

/**
 * Admin Analytics — structured like a social analytics product.
 *
 * What this replaces: an activation funnel hardcoded to 100k / 46k / 34k / 21k /
 * 9.1k on a platform with 14 users, three KPI tiles whose value was an em-dash
 * decorated with invented deltas ("+1.4%", "+3%"), and a signups chart bound to
 * `const GROWTH = [0,0,0,0,0,0,0,0,0,0,0,0]`.
 *
 * The structure follows what these tools actually lead with, in order: reach and
 * engagement headline, growth curve, cohort retention grid, when-the-audience-is-
 * awake heatmap, content performance by format, creators, audience composition.
 *
 * Two honesty rules run throughout:
 *  - a rate with an empty denominator renders "—", never 0%
 *  - every demographic breakdown shows how many profiles actually supplied the
 *    field, because most have not, and a top-cities list without that denominator
 *    implies the whole audience lives there
 */

import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Download,
  Eye,
  FileText,
  Heart,
  MessageCircle,
  RefreshCw,
  TrendingUp,
  UserPlus,
  Users,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/store";
import { Kpi, Panel, Pill, SectionHead, TrendChart, type Tone } from "./widgets";
import { delta, downloadCsv } from "@/lib/admin-overview";
import {
  DOW,
  cohortShade,
  compact,
  fetchAnalyticsBreakdowns,
  fetchAnalyticsCohorts,
  fetchAnalyticsHeatmap,
  fetchAnalyticsKpis,
  fetchAnalyticsSeries,
  heatGrid,
  hourLabel,
  peakSlot,
  pct,
  weekLabel,
  type AnalyticsBreakdowns,
  type AnalyticsDay,
  type AnalyticsKpis,
  type CohortRow,
  type HeatCell,
  type Labelled,
} from "@/lib/admin-analytics";

const RANGES = [7, 30, 90] as const;

const SERIES: { key: keyof Omit<AnalyticsDay, "day">; label: string; tone: Tone }[] = [
  { key: "reach", label: "Reach", tone: "brand" },
  { key: "impressions", label: "Impressions", tone: "info" },
  { key: "engagements", label: "Engagements", tone: "success" },
  { key: "follows", label: "Follows", tone: "ai" },
  { key: "signups", label: "Signups", tone: "warning" },
  { key: "total_users", label: "Total users", tone: "brand" },
];

/** Spread delta() into Kpi's separate `delta`/`up` props without undefined noise. */
function d(x: { label: string; up: boolean } | null): { delta?: string; up?: boolean } {
  return x ? { delta: x.label, up: x.up } : {};
}

export function AnalyticsAdmin() {
  const [days, setDays] = useState<number>(30);
  const [metric, setMetric] = useState<keyof Omit<AnalyticsDay, "day">>("reach");

  const [kpis, setKpis] = useState<AnalyticsKpis | null>(null);
  const [series, setSeries] = useState<AnalyticsDay[]>([]);
  const [cohorts, setCohorts] = useState<CohortRow[]>([]);
  const [heat, setHeat] = useState<HeatCell[]>([]);
  const [bd, setBd] = useState<AnalyticsBreakdowns | null>(null);

  const [loading, setLoading] = useState(true);
  const [errs, setErrs] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    // allSettled so one failing query leaves the rest of the page usable.
    const [k, s, c, h, b] = await Promise.allSettled([
      fetchAnalyticsKpis(days),
      fetchAnalyticsSeries(days),
      fetchAnalyticsCohorts(8),
      fetchAnalyticsHeatmap(days),
      fetchAnalyticsBreakdowns(days, 8),
    ]);
    const e: Record<string, string> = {};
    if (k.status === "fulfilled") setKpis(k.value); else e.kpis = k.reason?.message ?? "Failed to load";
    if (s.status === "fulfilled") setSeries(s.value ?? []); else e.series = s.reason?.message ?? "Failed to load";
    if (c.status === "fulfilled") setCohorts(c.value ?? []); else e.cohorts = c.reason?.message ?? "Failed to load";
    if (h.status === "fulfilled") setHeat(h.value ?? []); else e.heat = h.reason?.message ?? "Failed to load";
    if (b.status === "fulfilled") setBd(b.value); else e.bd = b.reason?.message ?? "Failed to load";
    setErrs(e);
    setLoading(false);
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  const active = SERIES.find((s) => s.key === metric) ?? SERIES[0];
  const chart = series.map((x) => ({
    label: new Date(x.day).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
    value: Number(x[metric] ?? 0),
  }));

  if (loading && !kpis) {
    return (
      <div className="space-y-4">
        <SectionHead title="Analytics" sub="Loading live metrics…" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="card h-[92px] animate-pulse bg-card-2" />
          ))}
        </div>
        <div className="card h-64 animate-pulse bg-card-2" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHead
        title="Analytics"
        sub={`Reach, retention and content performance · last ${days} days`}
        actions={
          <>
            <div className="flex overflow-hidden rounded-lg border border-line">
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setDays(r)}
                  className={cn(
                    "px-2.5 py-1.5 text-[11px] font-bold transition",
                    days === r ? "bg-brand text-white" : "text-ink-3 hover:bg-card-2",
                  )}
                >
                  {r}d
                </button>
              ))}
            </div>
            <button type="button" onClick={() => void load()} className={btn("soft", "sm")}>
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Refresh
            </button>
            <button
              type="button"
              className={btn("soft", "sm")}
              onClick={() => {
                if (!series.length) {
                  toast("Nothing loaded to export", "info");
                  return;
                }
                const csv = [
                  "day,reach,impressions,engagements,follows,signups,total_users",
                  ...series.map((x) =>
                    [x.day, x.reach, x.impressions, x.engagements, x.follows, x.signups, x.total_users].join(","),
                  ),
                ].join("\n");
                downloadCsv(`uniklife-analytics-${days}d-${new Date().toISOString().slice(0, 10)}.csv`, csv);
                toast("Analytics exported", "success");
              }}
            >
              <Download className="size-3.5" /> Export CSV
            </button>
          </>
        }
      />

      {errs.kpis && <Err message={errs.kpis} />}

      {/* ---------- headline: reach & engagement ---------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="People reached"
          value={compact(kpis?.reach)}
          icon={Users}
          {...d(delta(kpis?.reach ?? 0, kpis?.reach_prev ?? 0))}
          tone="brand"
        />
        <Kpi
          label="Impressions"
          value={compact(kpis?.impressions)}
          icon={Eye}
          {...d(delta(kpis?.impressions ?? 0, kpis?.impressions_prev ?? 0))}
          tone="info"
        />
        <Kpi
          label="Engagements"
          value={compact(kpis?.engagements)}
          icon={Heart}
          {...d(delta(kpis?.engagements ?? 0, kpis?.engagements_prev ?? 0))}
          tone="success"
        />
        <Kpi label="Engagement rate" value={pct(kpis?.engagement_pct)} icon={TrendingUp} tone="success" />

        <Kpi
          label="Views per person"
          value={kpis?.views_per_viewer == null ? "—" : String(kpis.views_per_viewer)}
          icon={Activity}
          tone="ai"
        />
        <Kpi
          label="New follows"
          value={compact(kpis?.follows)}
          icon={UserPlus}
          {...d(delta(kpis?.follows ?? 0, kpis?.follows_prev ?? 0))}
          tone="ai"
        />
        <Kpi
          label="Creators"
          value={`${compact(kpis?.creators)}${kpis?.creator_pct != null ? ` · ${kpis.creator_pct}%` : ""}`}
          icon={FileText}
          tone="warning"
        />
        <Kpi
          label="Avg interactions / post"
          value={kpis?.per_post == null ? "—" : String(kpis.per_post)}
          icon={MessageCircle}
          tone="brand"
        />
      </div>

      {/* ---------- growth curve ---------- */}
      <Panel
        title="Growth"
        sub={`${active.label} · daily`}
        action={
          <div className="scrollbar-thin flex max-w-[65%] gap-1 overflow-x-auto">
            {SERIES.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setMetric(s.key)}
                className={cn(
                  "shrink-0 rounded-full px-2 py-1 text-[10px] font-bold transition",
                  metric === s.key ? "bg-brand/10 text-brand" : "text-ink-3 hover:bg-card-2",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        }
      >
        {errs.series ? <Err message={errs.series} /> : (
          <TrendChart data={chart} tone={active.tone} height={200} format={(n) => compact(n)} />
        )}
      </Panel>

      {/* ---------- retention + heatmap ---------- */}
      <div className="grid gap-4 lg:grid-cols-2">
        <CohortPanel rows={cohorts} error={errs.cohorts} />
        <HeatPanel cells={heat} error={errs.heat} />
      </div>

      {/* ---------- reach funnel + content by format ---------- */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Reach funnel" sub={`Impressions to paid · last ${days} days`}>
          {errs.bd ? <Err message={errs.bd} /> : <Bars rows={bd?.reach_funnel.map((f) => ({ label: f.step, n: f.n })) ?? []} tone="bg-brand" />}
        </Panel>

        <Panel title="Content performance" sub="By format — average interactions, not volume">
          {errs.bd ? (
            <Err message={errs.bd} />
          ) : !bd?.by_kind.length ? (
            <Empty>No posts yet.</Empty>
          ) : (
            <div className="space-y-2">
              {bd.by_kind.map((k) => {
                const top = Math.max(...bd.by_kind.map((x) => x.avg_interactions), 1);
                return (
                  <div key={k.kind}>
                    <div className="flex items-baseline justify-between text-[12px]">
                      <span className="font-medium capitalize">{k.kind}</span>
                      <span className="text-ink-3">
                        <b className="text-ink-1">{k.avg_interactions}</b> avg · {k.posts} post
                        {k.posts === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-card-2">
                      <div
                        className="h-full rounded-full bg-success"
                        style={{ width: `${(k.avg_interactions / top) * 100}%` }}
                      />
                    </div>
                  </div>
                );
              })}
              <p className="pt-1 text-[10px] text-ink-3">
                Bars are average interactions per post, so a low-volume format that lands well
                still stands out.
              </p>
            </div>
          )}
        </Panel>
      </div>

      {/* ---------- reactions + creators ---------- */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="How people react" sub={`Reaction mix · last ${days} days`}>
          {errs.bd ? (
            <Err message={errs.bd} />
          ) : !bd?.reactions.length ? (
            <Empty>No reactions in this range.</Empty>
          ) : (
            <Bars rows={bd.reactions.map((r) => ({ label: r.key, n: r.n }))} tone="bg-danger" capitalize />
          )}
        </Panel>

        <Panel title="Top creators" sub="Ranked by interactions received">
          {errs.bd ? (
            <Err message={errs.bd} />
          ) : !bd?.creators.length ? (
            <Empty>No creators yet.</Empty>
          ) : (
            <div className="space-y-2">
              {bd.creators.map((c, i) => (
                <div key={c.id} className="flex items-center gap-3">
                  <span className="w-4 shrink-0 text-[11px] font-bold text-ink-3">{i + 1}</span>
                  <Avatar name={c.name || c.handle || "?"} src={c.avatar_url || undefined} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold">{c.name || c.handle || "Unnamed"}</p>
                    <p className="text-[10px] text-ink-3">
                      {c.posts} post{c.posts === 1 ? "" : "s"}
                    </p>
                  </div>
                  <Pill tone="success">{compact(c.interactions)}</Pill>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* ---------- audience composition ---------- */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Demo title="Top cities" rows={bd?.cities ?? []} known={bd?.cities_known ?? 0}
          total={bd?.total_users ?? 0} error={errs.bd} />
        <Demo title="Industries" rows={bd?.industries ?? []} known={bd?.industries_known ?? 0}
          total={bd?.total_users ?? 0} error={errs.bd} />
        <Demo title="Roles" rows={bd?.roles ?? []} known={bd?.roles_known ?? 0}
          total={bd?.total_users ?? 0} error={errs.bd} />
      </div>

      {/* ---------- other surfaces ---------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={`Messages (${days}d)`} value={compact(kpis?.messages)} icon={MessageCircle} tone="info" />
        <Kpi label={`Lesson views (${days}d)`} value={compact(kpis?.lesson_views)} icon={Eye} tone="ai" />
        <Kpi label={`Enrollments (${days}d)`} value={compact(kpis?.enrollments)} icon={UserPlus} tone="success" />
        <Kpi label={`Community joins (${days}d)`} value={compact(kpis?.community_joins)} icon={Users} tone="brand" />
      </div>
    </div>
  );
}

/* ------------------------------- sub-panels -------------------------------- */

function Err({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-xl bg-danger/10 px-3 py-2.5 text-[12px] text-danger">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-[13px] text-ink-3">{children}</p>;
}

/** Horizontal bars scaled to the largest row. */
function Bars({
  rows,
  tone,
  capitalize,
}: {
  rows: Labelled[];
  tone: string;
  capitalize?: boolean;
}) {
  if (!rows.length) return <Empty>No data in this range.</Empty>;
  const top = Math.max(...rows.map((r) => r.n), 1);
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="flex justify-between text-[12px]">
            <span className={capitalize ? "capitalize" : undefined}>{r.label}</span>
            <span className="font-semibold text-ink-3">
              {compact(r.n)}
              <span className="ml-1.5">{Math.round((r.n / top) * 100)}%</span>
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-card-2">
            <div className={cn("h-full rounded-full", tone)} style={{ width: `${(r.n / top) * 100}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Demographic breakdown with its coverage stated.
 *
 * `known` vs `total` is not decoration: at the time of writing only 4 of 14
 * profiles have a city, so "Top cities" without that line would read as the whole
 * audience rather than 29% of it.
 */
function Demo({
  title,
  rows,
  known,
  total,
  error,
}: {
  title: string;
  rows: Labelled[];
  known: number;
  total: number;
  error?: string;
}) {
  const coverage = total > 0 ? Math.round((known / total) * 100) : 0;
  return (
    <Panel
      title={title}
      sub={total > 0 ? `${known} of ${total} profiles (${coverage}%) supplied this` : undefined}
    >
      {error ? <Err message={error} /> : !rows.length ? (
        <Empty>Nobody has filled this in yet.</Empty>
      ) : (
        <>
          <Bars rows={rows} tone="bg-analytics" />
          {coverage < 60 && (
            <p className="mt-2 text-[10px] text-warning">
              Low coverage — treat the ranking as indicative, not representative.
            </p>
          )}
        </>
      )}
    </Panel>
  );
}

/**
 * Weekly cohort retention grid.
 *
 * Rows are signup weeks (newest first), columns are weeks since signup. Newer
 * cohorts are necessarily shorter, so the ragged right edge is correct rather than
 * missing data.
 */
function CohortPanel({ rows, error }: { rows: CohortRow[]; error?: string }) {
  if (error) {
    return (
      <Panel title="Retention" sub="Weekly cohorts">
        <Err message={error} />
      </Panel>
    );
  }
  if (!rows.length) {
    return (
      <Panel title="Retention" sub="Weekly cohorts">
        <Empty>Not enough signup history yet.</Empty>
      </Panel>
    );
  }

  const width = Math.max(...rows.map((r) => Math.max(0, ...r.cells.map((c) => c.offset))), 0) + 1;

  return (
    <Panel
      title="Retention"
      sub="Signup week × weeks later — share of the cohort still active"
    >
      <div className="scrollbar-thin overflow-x-auto">
        <table className="w-full text-left text-[11px]">
          <thead>
            <tr>
              <th className="py-1 pr-2 font-bold text-ink-3">Cohort</th>
              <th className="py-1 pr-2 font-bold text-ink-3">Size</th>
              {Array.from({ length: width }, (_, i) => (
                <th key={i} className="px-1 py-1 text-center font-bold text-ink-3">
                  W{i}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.week}>
                <td className="whitespace-nowrap py-1 pr-2 font-semibold">{weekLabel(r.week)}</td>
                <td className="py-1 pr-2 text-ink-3">{r.size}</td>
                {Array.from({ length: width }, (_, i) => {
                  const cell = r.cells.find((c) => c.offset === i);
                  return (
                    <td key={i} className="p-0.5">
                      {cell ? (
                        <div
                          className="grid h-7 place-items-center rounded text-[10px] font-bold"
                          style={{
                            background: cohortShade(cell.pct),
                            color: cell.pct >= 55 ? "#fff" : undefined,
                          }}
                          title={`${cell.n} of ${r.size} active in week ${i}`}
                        >
                          {cell.pct}%
                        </div>
                      ) : (
                        <div className="h-7 rounded bg-card-2/40" />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[10px] text-ink-3">
        W0 is the signup week itself. A W0 well below 100% means people registered and
        never did anything — an onboarding problem, not a retention one.
      </p>
    </Panel>
  );
}

/** 7×24 activity heatmap in IST, with the peak slot called out. */
function HeatPanel({ cells, error }: { cells: HeatCell[]; error?: string }) {
  if (error) {
    return (
      <Panel title="When the audience is active" sub="IST">
        <Err message={error} />
      </Panel>
    );
  }
  const grid = heatGrid(cells);
  const max = Math.max(1, ...cells.map((c) => c.n));
  const peak = peakSlot(cells);

  return (
    <Panel
      title="When the audience is active"
      sub={
        peak
          ? `Busiest: ${DOW[peak.dow]} around ${hourLabel(peak.hour)} IST`
          : "Engagement by day and hour, IST"
      }
    >
      {!cells.length ? (
        <Empty>No engagement recorded in this range.</Empty>
      ) : (
        <>
          <div className="scrollbar-thin overflow-x-auto">
            <div className="min-w-[420px]">
              {grid.map((row, dow) => (
                <div key={dow} className="flex items-center gap-1">
                  <span className="w-7 shrink-0 text-[10px] text-ink-3">{DOW[dow]}</span>
                  <div className="flex flex-1 gap-[2px]">
                    {row.map((n, hr) => (
                      <div
                        key={hr}
                        className="h-4 flex-1 rounded-[2px]"
                        style={{
                          background:
                            n === 0 ? "rgb(148 163 184 / 0.12)" : `rgb(37 99 235 / ${0.18 + (n / max) * 0.82})`,
                        }}
                        title={`${DOW[dow]} ${hourLabel(hr)} — ${n} action${n === 1 ? "" : "s"}`}
                      />
                    ))}
                  </div>
                </div>
              ))}
              <div className="mt-1 flex gap-1">
                <span className="w-7 shrink-0" />
                <div className="flex flex-1 justify-between text-[9px] text-ink-3">
                  <span>12am</span>
                  <span>6am</span>
                  <span>12pm</span>
                  <span>6pm</span>
                  <span>11pm</span>
                </div>
              </div>
            </div>
          </div>
          <p className="mt-2 text-[10px] text-ink-3">
            Counts reactions, comments and posts — the hours people respond, not the hours
            a page was loaded. Bucketed in IST, so the working day lines up.
          </p>
        </>
      )}
    </Panel>
  );
}
