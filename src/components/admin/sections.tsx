"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AlertTriangle,
  Ban,
  BadgeCheck,
  Bell,
  Blocks,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  Cpu,
  Database,
  Download,
  GitBranch,
  Layers,
  FileText,
  Flag,
  Gauge,
  Gift,
  GraduationCap,
  HardDrive,
  IndianRupee,
  KeyRound,
  Landmark,
  Lock,
  Mail,
  Megaphone,
  MessageCircle,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Send,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  UsersRound,
  Wallet,
  Webhook,
  Zap,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { StorageSection } from "@/components/admin/storage-settings";
import { Tabs } from "@/components/ui/tabs";
import {
  addCoupon,
  deleteCoupon,
  grantComp,
  revokeComp,
  toast,
  toggleCoupon,
  updatePlanPrice,
  useStore,
} from "@/lib/store";
import { refetchNow } from "@/lib/supabase/live";
import { couponLabel, getPlan, PLAN_ORDER, PLANS as CATALOG, type PlanId } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { toCsv } from "@/lib/csv";
import {
  DB_SERVICES,
  DB_TABLES,
  FEATURE_FLAGS,
  INDEX_KINDS,
  PARTITIONS,
  PERF_GOALS,
  PLANS,
  SCALING,
  TICKETS,
  TRANSACTIONS,
  type AdminUser,
  type UserStatus,
} from "./data";
import { UserDetail, download } from "./user-detail";
import { UserImportModal } from "./user-import";
import { CommunityAdmin } from "./community-admin";
import { BusinessesAdmin } from "./businesses-admin";
import { ModerationAdmin } from "./moderation-admin";
import { MobileConfigSection } from "./mobile-config";
import { AiAdmin } from "./ai-admin";
import { AnalyticsAdmin } from "./analytics-admin";
import { CmsAdmin } from "./cms-admin";
import { SeoAdmin } from "./seo-admin";
import { CommunicationsAdmin } from "./communications-admin";
import { MonetizationAdmin } from "./monetization-admin";
import { IntegrationsAdmin } from "./integrations-admin";
import { ReferralsAdmin } from "./referrals-admin";
import { SECURITY_LEVELS } from "./data";
import { LmsAdmin } from "./lms-admin";
import { EventsAdmin } from "./events-admin";
import { StaffAdmin } from "./staff-admin";
import { SecurityAdmin } from "./security-admin";
import { useStaffAccess } from "./staff-access";
import { SLUG_PERMISSION } from "@/lib/platform-rbac";
import { EmptyState } from "@/components/ui/empty-state";
import { logAuditEvent } from "@/lib/platform-staff-ops";
import { Donut, Kpi, Panel, Pill, SectionHead, Table, TrendChart, type Tone } from "./widgets";
import {
  ago,
  auditCsv,
  bytes,
  compact,
  delta,
  downloadCsv,
  fetchAuditLogs,
  fetchOverviewHealth,
  fetchOverviewKpis,
  fetchOverviewLists,
  fetchOverviewSeries,
  inr,
  overviewCsv,
  pct,
  type AuditRowLive,
  type OverviewDay,
  type OverviewHealth,
  type OverviewKpis,
  type OverviewLists,
} from "@/lib/admin-overview";

function SectionGuard({ slug, children }: { slug: string; children: React.ReactNode }) {
  const { canSlug, can, ready } = useStaffAccess();
  if (!ready) {
    return <div className="py-16 text-center text-sm text-ink-3">Checking permissions…</div>;
  }
  if (!canSlug(slug) && !can("*")) {
    const need = SLUG_PERMISSION[slug] ?? "admin.access";
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Access denied"
        description={`You need the “${need}” permission for this section. Ask a Platform Owner or Super Admin to update your role.`}
      />
    );
  }
  return <>{children}</>;
}

/* ============================== registry ================================== */

export function AdminSection({ slug }: { slug: string }) {
  let body: React.ReactNode;
  switch (slug) {
    case "": body = <Overview />; break;
    case "users": body = <UsersSection />; break;
    case "businesses": body = <BusinessesAdmin />; break;
    case "marketplace": body = <Marketplace />; break;
    case "communities": body = <CommunityAdmin />; break;
    case "learning": body = <LmsAdmin />; break;
    case "events": body = <EventsAdmin />; break;
    case "moderation": body = <ModerationAdmin />; break;
    case "crm": body = <Crm />; break;
    case "support": body = <Support />; break;
    case "security": body = <SecurityAdmin />; break;
    case "staff": body = <StaffAdmin />; break;
    case "logs": body = <Logs />; break;
    case "analytics": body = <AnalyticsAdmin />; break;
    case "ai": body = <AiAdmin />; break;
    case "communications": body = <CommunicationsAdmin />; break;
    case "finance": body = <Finance />; break;
    case "referrals": body = <ReferralsAdmin />; break;
    case "notifications": body = <Notifications />; break;
    case "mobile": body = <MobileConfigSection />; break;
    case "feed-promo": body = <CmsAdmin defaultTab="feed" />; break;
    case "flags": body = <Flags />; break;
    case "cms": body = <CmsAdmin />; break;
    case "seo": body = <SeoAdmin />; break;
    case "reports": body = <Reports />; break;
    case "integrations": body = <IntegrationsAdmin />; break;
    case "database": body = <DatabaseSection />; break;
    case "storage": body = <StorageSection />; break;
    default: body = <Overview />;
  }
  return <SectionGuard slug={slug === "" ? "" : slug}>{body}</SectionGuard>;
}

/* ================================ Overview ================================ */

/**
 * Platform overview.
 *
 * Everything on this page is read from the database through the four staff-gated
 * RPCs in migration 0083. It replaces a mock: every KPI was the literal string
 * "0" or "—", the growth chart was a hardcoded array of twelve zeros, "System
 * health" showed four 100% rings that were never measured, and the three
 * data-looking panels read ADMIN_REPORTS / AUDIT_LOG / ADMIN_USERS — all
 * `export const x = []` — so they rendered their empty state no matter what the
 * platform was doing. audit_logs alone had 127 rows at the time.
 *
 * Nulls render as "—" throughout and are never coerced to 0. A rate with an empty
 * denominator (engagement with no views, retention with no cohort) is unknown, not
 * zero, and showing 0% would be the same class of lie as the mock.
 */

const RANGES = [7, 30, 90] as const;

/** Which series the growth chart is showing. */
const METRICS: { key: keyof Omit<OverviewDay, "day">; label: string; tone: Tone }[] = [
  { key: "active", label: "Active users", tone: "brand" },
  { key: "signups", label: "Signups", tone: "success" },
  { key: "posts", label: "Posts", tone: "info" },
  { key: "views", label: "Views", tone: "ai" },
  { key: "messages", label: "Messages", tone: "warning" },
  { key: "revenue", label: "Revenue", tone: "success" },
];

function Overview() {
  const [days, setDays] = useState<number>(30);
  const [metric, setMetric] = useState<keyof Omit<OverviewDay, "day">>("active");

  const [kpis, setKpis] = useState<OverviewKpis | null>(null);
  const [series, setSeries] = useState<OverviewDay[]>([]);
  const [lists, setLists] = useState<OverviewLists | null>(null);
  const [health, setHealth] = useState<OverviewHealth | null>(null);

  const [loading, setLoading] = useState(true);
  /** Per-source errors: one failing panel must not blank the dashboard. */
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [refreshedAt, setRefreshedAt] = useState<number>(0);

  const load = useCallback(async (opts?: { quiet?: boolean }) => {
    if (!opts?.quiet) setLoading(true);
    // allSettled, not all: a failure in any one RPC still renders the rest.
    const [k, s, l, h] = await Promise.allSettled([
      fetchOverviewKpis(days),
      fetchOverviewSeries(days),
      fetchOverviewLists(6),
      fetchOverviewHealth(),
    ]);
    const next: Record<string, string> = {};
    if (k.status === "fulfilled") setKpis(k.value);
    else next.kpis = k.reason?.message ?? "Failed to load metrics";
    if (s.status === "fulfilled") setSeries(s.value ?? []);
    else next.series = s.reason?.message ?? "Failed to load the trend";
    if (l.status === "fulfilled") setLists(l.value);
    else next.lists = l.reason?.message ?? "Failed to load activity";
    if (h.status === "fulfilled") setHealth(h.value);
    else next.health = h.reason?.message ?? "Failed to probe health";
    setErrs(next);
    setRefreshedAt(Date.now());
    setLoading(false);
  }, [days]);

  useEffect(() => {
    void load();
  }, [load]);

  // Quiet auto-refresh so a console left open on a wall display stays current
  // without flashing skeletons every minute.
  useEffect(() => {
    const t = window.setInterval(() => void load({ quiet: true }), 60_000);
    return () => window.clearInterval(t);
  }, [load]);

  const activeMetric = METRICS.find((m) => m.key === metric) ?? METRICS[0];
  const chartData = series.map((d) => ({
    label: new Date(d.day).toLocaleDateString("en-IN", { day: "numeric", month: "short" }),
    value: Number(d[metric] ?? 0),
  }));

  /** DAU/MAU — the standard social-platform stickiness ratio. */
  const stickiness = kpis && kpis.mau > 0 ? Math.round((kpis.dau / kpis.mau) * 1000) / 10 : null;

  if (loading && !kpis) return <OverviewSkeleton />;

  return (
    <div className="space-y-5">
      <SectionHead
        title="Platform overview"
        sub={
          refreshedAt
            ? `Live from the database · updated ${new Date(refreshedAt).toLocaleTimeString("en-IN")}`
            : "Live from the database"
        }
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
                if (!kpis && !series.length) {
                  toast("Nothing loaded to export", "info");
                  return;
                }
                downloadCsv(`unikbiz-overview-${days}d-${new Date().toISOString().slice(0, 10)}.csv`,
                  overviewCsv(kpis, series));
                toast("Overview exported", "success");
              }}
            >
              <Download className="size-3.5" /> Export CSV
            </button>
          </>
        }
      />

      {errs.kpis && <PanelError message={errs.kpis} />}

      {/* ---------------- audience ---------------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Daily active" value={compact(kpis?.dau)} icon={Users} tone="brand" />
        <Kpi label="Weekly active" value={compact(kpis?.wau)} icon={UsersRound} tone="info" />
        <Kpi label="Monthly active" value={compact(kpis?.mau)} icon={Activity} tone="ai" />
        <Kpi
          label="Stickiness (DAU/MAU)"
          value={stickiness == null ? "—" : `${stickiness}%`}
          icon={Zap}
          tone={stickiness != null && stickiness >= 20 ? "success" : "warning"}
        />
        <Kpi
          label={`New signups (${days}d)`}
          value={compact(kpis?.users_new)}
          icon={Users}
          {...spread(delta(kpis?.users_new ?? 0, kpis?.users_new_prev ?? 0))}
          tone="success"
        />
        <Kpi label="Total users" value={compact(kpis?.users_total)} icon={UsersRound} tone="muted" />
        <Kpi
          label="Retention (prev cohort)"
          value={pct(kpis?.retention_pct)}
          icon={RefreshCw}
          tone="info"
        />
        <Kpi label="Completed setup" value={compact(kpis?.users_onboarded)} icon={BadgeCheck} tone="success" />
      </div>

      {/* ---------------- growth + health ---------------- */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          title="Platform growth"
          sub={`${activeMetric.label} · last ${days} days`}
          className="lg:col-span-2"
          action={
            <div className="scrollbar-thin flex max-w-[60%] gap-1 overflow-x-auto">
              {METRICS.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => setMetric(m.key)}
                  className={cn(
                    "shrink-0 rounded-full px-2 py-1 text-[10px] font-bold transition",
                    metric === m.key ? "bg-brand/10 text-brand" : "text-ink-3 hover:bg-card-2",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          }
        >
          {errs.series ? (
            <PanelError message={errs.series} />
          ) : (
            <TrendChart
              data={chartData}
              tone={activeMetric.tone}
              height={180}
              format={metric === "revenue" ? (n) => inr(n) : (n) => compact(n)}
            />
          )}
        </Panel>

        <HealthPanel health={health} error={errs.health} />
      </div>

      {/* ---------------- engagement ---------------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label={`Posts (${days}d)`}
          value={compact(kpis?.posts_period)}
          icon={FileText}
          {...spread(delta(kpis?.posts_period ?? 0, kpis?.posts_prev ?? 0))}
          tone="brand"
        />
        <Kpi
          label={`Views (${days}d)`}
          value={compact(kpis?.views_period)}
          icon={Play}
          {...spread(delta(kpis?.views_period ?? 0, kpis?.views_prev ?? 0))}
          tone="info"
        />
        <Kpi label="Engagement rate" value={pct(kpis?.engagement_pct)} icon={TrendingUp} tone="success" />
        <Kpi
          label={`Reactions + comments`}
          value={compact((kpis?.reactions_period ?? 0) + (kpis?.comments_period ?? 0))}
          icon={MessageCircle}
          tone="ai"
        />
      </div>

      {/* ---------------- commerce ---------------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label={`Revenue (${days}d)`}
          value={inr(kpis?.revenue_period)}
          icon={IndianRupee}
          {...spread(delta(kpis?.revenue_period ?? 0, kpis?.revenue_prev ?? 0))}
          tone="success"
        />
        <Kpi
          label="Pending payments"
          value={`${compact(kpis?.payments_pending)} · ${inr(kpis?.payments_pending_value)}`}
          icon={Wallet}
          tone={kpis && kpis.payments_pending > 0 ? "warning" : "muted"}
        />
        <Kpi
          label="Verified businesses"
          value={`${compact(kpis?.biz_verified)} / ${compact(kpis?.biz_total)}`}
          icon={Building2}
          tone="success"
        />
        <Kpi
          label="Open RFQs · quotes"
          value={`${compact(kpis?.rfqs_open)} · ${compact(kpis?.quotes_period)}`}
          icon={Store}
          tone="warning"
        />
      </div>

      {/* ---------------- trust & safety + audit ---------------- */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Moderation queue"
          sub={
            kpis?.reports_oldest_hours != null
              ? `Oldest open report waiting ${kpis.reports_oldest_hours}h`
              : "Needs a human"
          }
          action={<a href="/admin/moderation" className="text-[11px] font-bold text-brand">Open</a>}
        >
          {errs.lists ? (
            <PanelError message={errs.lists} />
          ) : !lists?.reports.length ? (
            <p className="py-6 text-center text-[13px] text-ink-3">Queue is empty — no open reports.</p>
          ) : (
            <div className="space-y-2">
              {lists.reports.map((r) => (
                <div key={r.id} className="flex items-center gap-3 rounded-xl bg-card-2 px-3 py-2">
                  <ShieldAlert className="size-4 shrink-0 text-danger" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold">
                      {r.subject_label || r.subject_id || "Unknown subject"}
                    </p>
                    <p className="truncate text-[10px] text-ink-3">
                      {r.subject_type} · {r.reason}
                      {r.reporter ? ` · by ${r.reporter}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 text-[10px] text-ink-3">{ago(r.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Recent admin activity"
          sub="Staff audit trail"
          action={<a href="/admin/logs" className="text-[11px] font-bold text-brand">All logs</a>}
        >
          {errs.lists ? (
            <PanelError message={errs.lists} />
          ) : !lists?.audit.length ? (
            <p className="py-6 text-center text-[13px] text-ink-3">No audit events yet.</p>
          ) : (
            <div className="space-y-2">
              {lists.audit.map((a) => (
                <div key={a.id} className="flex items-center gap-3 text-[12px]">
                  <span className="w-14 shrink-0 text-[10px] text-ink-3">{ago(a.created_at)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    <b className="font-semibold">{a.actor}</b> · {a.action}{" "}
                    <span className="text-ink-3">{a.subject_type}</span>
                  </span>
                  {a.rolled_back && <Pill tone="warning">rolled back</Pill>}
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* ---------------- activation + surfaces ---------------- */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Activation" sub="Overlapping populations, ordered by commitment">
          {!lists?.funnel.length ? (
            <p className="py-6 text-center text-[13px] text-ink-3">No users yet.</p>
          ) : (
            <div className="space-y-2">
              {lists.funnel.map((f) => {
                const top = lists.funnel[0]?.n || 1;
                return (
                  <div key={f.step}>
                    <div className="flex justify-between text-[12px]">
                      <span>{f.step}</span>
                      <span className="font-semibold text-ink-3">
                        {compact(f.n)}
                        {top > 0 && <span className="ml-1.5 text-ink-3">{Math.round((f.n / top) * 100)}%</span>}
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-card-2">
                      <div className="h-full rounded-full bg-brand" style={{ width: `${(f.n / top) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>

        <Panel title="What people view" sub="Content views by surface">
          {!lists?.views_by_kind.length ? (
            <p className="py-6 text-center text-[13px] text-ink-3">No views recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {lists.views_by_kind.map((v) => {
                const top = lists.views_by_kind[0]?.n || 1;
                return (
                  <div key={v.kind}>
                    <div className="flex justify-between text-[12px]">
                      <span className="capitalize">{v.kind}</span>
                      <span className="font-semibold text-ink-3">{compact(v.n)}</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-card-2">
                      <div className="h-full rounded-full bg-analytics" style={{ width: `${(v.n / top) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      {/* ---------------- top content + event bus ---------------- */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Top content" sub="Ranked by interactions, not views">
          {!lists?.top_posts.length ? (
            <p className="py-6 text-center text-[13px] text-ink-3">No posts yet.</p>
          ) : (
            <div className="space-y-2">
              {lists.top_posts.map((p) => (
                <div key={p.id} className="rounded-xl bg-card-2 px-3 py-2">
                  <p className="line-clamp-2 text-[12px] font-medium">{p.text || `(${p.kind} post)`}</p>
                  <p className="mt-1 flex flex-wrap gap-x-2 text-[10px] text-ink-3">
                    <span>{p.author ?? "Unknown"}</span>
                    <span>· {compact(p.likes)} likes</span>
                    <span>· {compact(p.comments)} comments</span>
                    <span>· {compact(p.views)} views</span>
                    <span>· {ago(p.created_at)}</span>
                  </p>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Event stream"
          sub="domain_events — the bus webhooks and connectors read"
          action={<a href="/admin/integrations" className="text-[11px] font-bold text-brand">Integrations</a>}
        >
          {!lists?.events.length ? (
            <p className="py-6 text-center text-[13px] text-ink-3">No platform events emitted yet.</p>
          ) : (
            <div className="space-y-2">
              {lists.events.map((e) => (
                <div key={e.id} className="flex items-center gap-2 text-[12px]">
                  <span className="w-14 shrink-0 text-[10px] text-ink-3">{ago(e.created_at)}</span>
                  <code className="min-w-0 flex-1 truncate text-[11px]">{e.topic}</code>
                  <Pill tone={e.processed ? "success" : "warning"}>{e.processed ? "sent" : "queued"}</Pill>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* ---------------- new users + clients ---------------- */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel
          title="Newest accounts"
          sub="Signup quality check"
          action={<a href="/admin/users" className="text-[11px] font-bold text-brand">All users</a>}
        >
          {!lists?.new_users.length ? (
            <p className="py-6 text-center text-[13px] text-ink-3">No users yet.</p>
          ) : (
            <div className="space-y-2">
              {lists.new_users.map((u) => (
                <div key={u.id} className="flex items-center gap-3">
                  <Avatar name={u.name || u.handle || "?"} src={u.avatar_url || undefined} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold">
                      {u.name || u.handle || "Unnamed"}
                      {u.verified && <BadgeCheck className="ml-1 inline size-3 text-success" />}
                    </p>
                    <p className="truncate text-[10px] text-ink-3">
                      {u.city || "No city"} · {ago(u.created_at)}
                    </p>
                  </div>
                  <Pill tone={u.onboarded ? "success" : "muted"}>{u.onboarded ? "set up" : "incomplete"}</Pill>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel
          title="Clients in the wild"
          sub="Android ships via the in-app manifest, so an old tail means updates are not landing"
          action={<a href="/admin/mobile" className="text-[11px] font-bold text-brand">Mobile</a>}
        >
          {!lists?.clients.length ? (
            <p className="py-6 text-center text-[13px] text-ink-3">No devices registered yet.</p>
          ) : (
            <div className="space-y-1.5">
              {lists.clients.map((c) => (
                <div
                  key={`${c.platform}-${c.app_version}`}
                  className="flex items-center gap-3 rounded-lg bg-card-2 px-3 py-1.5"
                >
                  <Smartphone className="size-3.5 shrink-0 text-ink-3" />
                  <span className="text-[12px] font-semibold capitalize">{c.platform}</span>
                  <code className="text-[11px] text-ink-3">{c.app_version}</code>
                  <span className="ml-auto text-[11px] text-ink-3">
                    {c.n} device{c.n === 1 ? "" : "s"} · {c.active_24h} active 24h
                  </span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      {/* ---------------- cost & reliability ---------------- */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label={`AI requests (${days}d)`} value={compact(kpis?.ai_requests)} icon={Sparkles} tone="ai" />
        <Kpi
          label="AI spend"
          value={kpis && kpis.ai_cost_usd > 0 ? `$${kpis.ai_cost_usd.toFixed(2)}` : "—"}
          icon={Wallet}
          tone="ai"
        />
        <Kpi
          label="AI error rate"
          value={pct(kpis?.ai_error_pct)}
          icon={AlertTriangle}
          tone={rateTone(kpis?.ai_error_pct)}
        />
        <Kpi
          label="AI p95 latency"
          value={kpis?.ai_p95_ms == null ? "—" : `${(kpis.ai_p95_ms / 1000).toFixed(1)}s`}
          icon={Gauge}
          tone={kpis?.ai_p95_ms != null && kpis.ai_p95_ms > 10_000 ? "warning" : "success"}
        />
      </div>
    </div>
  );
}

/** Amber past 1%, red past 5%; muted when there is no traffic to rate. */
function rateTone(v: number | null | undefined): Tone {
  if (v == null) return "muted";
  if (v >= 5) return "danger";
  if (v >= 1) return "warning";
  return "success";
}

/**
 * Kpi takes `delta` and `up` as separate props, but delta() returns one object or
 * null — this spreads it without leaving `delta={undefined}` on every tile.
 */
function spread(d: { label: string; up: boolean } | null): { delta?: string; up?: boolean } {
  return d ? { delta: d.label, up: d.up } : {};
}

function PanelError({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-xl bg-danger/10 px-3 py-2.5 text-[12px] text-danger">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

/**
 * Real health, or an explicit "not measured".
 *
 * The previous version drew four rings at a hardcoded 100% labelled "Ready",
 * "Supabase", "Buckets" and "Live" — green whatever was happening. These are all
 * observed: round-trip time for a real query, buffer cache hit ratio, live
 * connection count against max_connections, and 24h error rates. Anything Postgres
 * cannot see about itself is left blank rather than assumed healthy.
 */
function HealthPanel({ health, error }: { health: OverviewHealth | null; error?: string }) {
  if (error) {
    return (
      <Panel title="System health" sub="Measured">
        <PanelError message={error} />
      </Panel>
    );
  }
  if (!health) {
    return (
      <Panel title="System health" sub="Measured">
        <p className="py-6 text-center text-[13px] text-ink-3">Probing…</p>
      </Panel>
    );
  }

  const connPct = health.connection_limit
    ? Math.round((health.connections / health.connection_limit) * 100)
    : null;

  const rows: { label: string; value: string; tone?: Tone }[] = [
    { label: "DB round trip", value: `${health.db_latency_ms} ms`,
      tone: health.db_latency_ms > 250 ? "warning" : "success" },
    { label: "Database size", value: bytes(health.db_size_bytes) },
    { label: "Connections", value: `${health.connections} / ${health.connection_limit}`,
      tone: connPct != null && connPct > 80 ? "danger" : connPct != null && connPct > 60 ? "warning" : "success" },
    { label: "AI errors (24h)", value: pct(health.ai_error_pct_24h), tone: rateTone(health.ai_error_pct_24h) },
    { label: "API errors (24h)", value: pct(health.api_error_pct_24h), tone: rateTone(health.api_error_pct_24h) },
    { label: "Webhook failures (24h)", value: compact(health.webhook_fail_24h),
      tone: health.webhook_fail_24h > 0 ? "warning" : "success" },
    { label: "Unprocessed events", value: compact(health.events_unprocessed),
      tone: health.events_unprocessed > 0 ? "warning" : "success" },
    { label: "R2 storage", value: health.storage_configured ? "Configured" : "Not configured",
      tone: health.storage_configured ? "success" : "danger" },
  ];

  return (
    <Panel title="System health" sub="Measured, not assumed">
      <div className="flex flex-col items-center gap-2">
        <Donut
          value={health.cache_hit_pct == null ? 0 : Math.round(health.cache_hit_pct)}
          tone={
            health.cache_hit_pct == null ? "muted"
              : health.cache_hit_pct >= 99 ? "success"
              : health.cache_hit_pct >= 95 ? "warning" : "danger"
          }
          label="cache"
        />
        <p className="text-[10px] text-ink-3">
          {health.cache_hit_pct == null ? "Cache ratio unavailable" : "Buffer cache hit ratio"}
        </p>
      </div>
      <div className="mt-3 space-y-1.5 border-t border-line pt-3">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-ink-3">{r.label}</span>
            <span className={cn("font-bold", r.tone === "danger" && "text-danger",
              r.tone === "warning" && "text-warning", r.tone === "success" && "text-success")}>
              {r.value}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[10px] text-ink-3">
        Edge functions, CDN and auth uptime are not observable from inside Postgres and
        are deliberately not shown rather than reported green.
      </p>
    </Panel>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-5">
      <SectionHead title="Platform overview" sub="Loading live metrics…" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="card h-[92px] animate-pulse bg-card-2" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card h-56 animate-pulse bg-card-2 lg:col-span-2" />
        <div className="card h-56 animate-pulse bg-card-2" />
      </div>
    </div>
  );
}

/* ================================= Users ================================= */

const USER_PILL: Record<UserStatus, Tone> = { active: "success", pending: "warning", suspended: "muted", banned: "danger" };

function parseAccountStatus(raw: unknown): UserStatus {
  const v = typeof raw === "string" ? raw.toLowerCase() : "";
  if (v === "suspended" || v === "pending" || v === "banned") return v;
  return "active";
}

/** Page size for the user list. Small enough to render instantly at any table size. */
const USERS_PER_PAGE = 100;

/**
 * The user's plan, and whether it was paid for.
 *
 * The "granted" marker matters: after a 10,000-row import the difference between a
 * customer and a gifted account is invisible otherwise, and it is exactly the
 * distinction anyone looking at this table is trying to make.
 */
function PlanPill({ plan, imported }: { plan?: string; imported?: boolean }) {
  const p = (plan || "free").toLowerCase();
  if (p === "free") return <span className="text-[12px] text-ink-3">Free</span>;
  return (
    <span className="flex flex-col items-start gap-0.5">
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-[11px] font-bold capitalize",
          p === "max" ? "bg-brand/10 text-brand" : "bg-info/10 text-info",
        )}
      >
        {p}
      </span>
      {imported && <span className="text-[10px] text-ink-3">granted</span>}
    </span>
  );
}

function UsersSection() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | UserStatus>("all");
  const [selected, setSelected] = useState<AdminUser | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [loadingUsers, setLoadingUsers] = useState(false);
  /** Filters applied server-side, so they work across every user and not just a page. */
  const [districtFilter, setDistrictFilter] = useState("all");
  const [planFilter, setPlanFilter] = useState<"all" | "free" | "pro" | "max">("all");
  const [page, setPage] = useState(0);
  const [totalUsers, setTotalUsers] = useState(0);
  /** Every district present in the data, for the filter — one cheap distinct query. */
  const [districts, setDistricts] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);
  /** user_id → AI request count (and tokens) for list column */
  const [aiUsageMap, setAiUsageMap] = useState<Record<string, { requests: number; tokens: number }>>({});

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true);
    try {
      const { supabase } = await import("@/lib/supabase/client");
      const { listAllUserAiUsage } = await import("@/lib/ai-services");
      if (!supabase) {
        setUsers([]);
        return;
      }

      // One page at a time, filtered and counted by Postgres. The alternative — fetch
      // the newest 500 and filter in the browser — silently hides everyone else once
      // the table passes 500 rows, and a search that finds nothing looks identical to
      // a search with no matches.
      let data: Record<string, unknown>[] | null = null;
      let error: { message: string } | null = null;
      let total = 0;
      {
        const term = q.trim();
        const build = (cols: string) => {
          let sel = supabase!
            .from("profiles")
            .select(cols, { count: "exact" })
            .order("created_at", { ascending: false })
            .range(page * USERS_PER_PAGE, page * USERS_PER_PAGE + USERS_PER_PAGE - 1);
          if (term) {
            // Escape the PostgREST or() separators, or a comma in the search box
            // becomes a second condition and the query fails.
            const safe = term.replace(/[,()]/g, " ").trim();
            if (safe) {
              sel = sel.or(
                ["name", "email", "phone", "city", "district", "company", "handle"]
                  .map((c) => `${c}.ilike.%${safe}%`)
                  .join(","),
              );
            }
          }
          if (statusFilter !== "all") sel = sel.eq("account_status", statusFilter);
          if (districtFilter !== "all") sel = sel.eq("district", districtFilter);
          return sel;
        };

        const res = await build(
          "id, name, email, role, trust_score, created_at, phone, city, district, industry, company, handle, avatar_url, verified, bio, website, account_status",
        );
        data = (res.data as Record<string, unknown>[] | null) ?? null;
        error = res.error;
        total = res.count ?? 0;
      }

      setTotalUsers(total);
      const usage = await listAllUserAiUsage();

      // Plans live in user_subscriptions, not on the profile. One query for the whole
      // page rather than one per row.
      const planMap = new Map<string, { plan: string; imported: boolean }>();
      {
        const ids = (data ?? []).map((r) => String(r.id || "")).filter(Boolean);
        if (ids.length) {
          const { data: subs } = await supabase
            .from("user_subscriptions")
            .select("user_id, plan_key, status, source, current_period_end")
            .in("user_id", ids);
          for (const row of subs ?? []) {
            const s2 = row as {
              user_id: string;
              plan_key?: string;
              status?: string;
              source?: string;
              current_period_end?: string | null;
            };
            // An expired grant is not a plan. Showing "pro" next to a lapsed row is
            // how an admin ends up believing 10,000 people still have Pro.
            const lapsed =
              !!s2.current_period_end && new Date(s2.current_period_end).getTime() < Date.now();
            const active = (s2.status === "active" || s2.status === "comp") && !lapsed;
            planMap.set(String(s2.user_id), {
              plan: active ? String(s2.plan_key || "free") : "free",
              imported: s2.source === "import",
            });
          }
        }
      }

      if (error || !data) {
        if (error) toast(error.message, "danger");
        setUsers([]);
        return;
      }

      const ids = data.map((r) => String(r.id || "")).filter(Boolean);
      const bizCount = new Map<string, number>();
      if (ids.length) {
        const { data: owned } = await supabase.from("businesses").select("owner_id").in("owner_id", ids);
        for (const row of owned ?? []) {
          const oid = String((row as { owner_id?: string }).owner_id || "");
          if (oid) bizCount.set(oid, (bizCount.get(oid) ?? 0) + 1);
        }
        const { data: memberships } = await supabase
          .from("business_members")
          .select("user_id, business_id")
          .in("user_id", ids)
          .eq("status", "active");
        // Union memberships with ownership (don't double-count same business if we only have counts)
        // For list KPI we use max(owned, memberships) approx — count distinct via set per user is heavy;
        // show owned count primarily, bump if memberships exist without ownership rows.
        const memberOnly = new Map<string, Set<string>>();
        for (const m of memberships ?? []) {
          const uid = String((m as { user_id: string }).user_id);
          const bid = String((m as { business_id: string }).business_id);
          if (!memberOnly.has(uid)) memberOnly.set(uid, new Set());
          memberOnly.get(uid)!.add(bid);
        }
        for (const [uid, set] of memberOnly) {
          const ownedN = bizCount.get(uid) ?? 0;
          bizCount.set(uid, Math.max(ownedN, set.size));
        }
      }

      const remote: AdminUser[] = data.map((r) => {
        const id = (r.id as string) || undefined;
        return {
          id,
          name: (r.name as string) || "Member",
          email: (r.email as string) || "",
          role: (r.role as string) || "Member",
          status: parseAccountStatus(r.account_status),
          trust: typeof r.trust_score === "number" ? r.trust_score : 0,
          joined: r.created_at
            ? new Date(String(r.created_at)).toLocaleDateString("en-IN", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : "—",
          createdAt: r.created_at ? String(r.created_at) : undefined,
          phone: (r.phone as string) || undefined,
          city: (r.city as string) || undefined,
          company: (r.company as string) || undefined,
          handle: (r.handle as string) || undefined,
          avatarUrl: (r.avatar_url as string) || undefined,
          verified: r.verified === true,
          bio: (r.bio as string) || undefined,
          website: (r.website as string) || undefined,
          businessCount: id ? bizCount.get(id) ?? 0 : 0,
          district: (r.district as string) || undefined,
          businessType: (r.industry as string) || undefined,
          plan: id ? planMap.get(id)?.plan ?? "free" : "free",
          planImported: id ? planMap.get(id)?.imported === true : false,
        };
      });
      setUsers(remote.filter((u) => u.email || u.name));
      if (usage.data) {
        const map: Record<string, { requests: number; tokens: number }> = {};
        for (const [uid, row] of Object.entries(usage.data)) {
          map[uid] = { requests: row.requests, tokens: row.total_tokens };
        }
        setAiUsageMap(map);
      }
    } finally {
      setLoadingUsers(false);
    }
  }, [q, statusFilter, districtFilter, page]);

  useEffect(() => {
    // Typing straight into a query against a 10,000-row table would fire a request per
    // keystroke; 300ms is long enough to coalesce a word and short enough to feel live.
    const t = window.setTimeout(() => void loadUsers(), q ? 300 : 0);
    return () => window.clearTimeout(t);
  }, [loadUsers, q]);

  // Any filter change invalidates the page number — staying on page 7 of a result set
  // that now has two pages shows an empty table.
  useEffect(() => {
    setPage(0);
  }, [q, statusFilter, districtFilter]);

  // The district list for the filter. Loaded once: it changes only on import.
  useEffect(() => {
    void (async () => {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const { data } = await supabase
        .from("profiles")
        .select("district")
        .not("district", "is", null)
        .limit(5000);
      const set = new Set<string>();
      for (const r of data ?? []) {
        const d = String((r as { district?: string }).district || "").trim();
        if (d) set.add(d);
      }
      setDistricts([...set].sort((a, b) => a.localeCompare(b)));
    })();
  }, []);

  useEffect(() => {
    let ch: { unsubscribe?: () => void } | null = null;
    let cancelled = false;
    (async () => {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const channel = supabase
        .channel("admin-users")
        .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () => {
          void loadUsers();
        })
        .on("postgres_changes", { event: "*", schema: "public", table: "businesses" }, () => {
          void loadUsers();
        })
        .subscribe();
      ch = channel;
      // Unmounted before the async import resolved — tear the channel down now,
      // otherwise this fixed-name ("admin-users") channel is orphaned forever.
      if (cancelled) {
        ch = null;
        void supabase.removeChannel(channel as Parameters<typeof supabase.removeChannel>[0]);
      }
    })();
    return () => {
      cancelled = true;
      void (async () => {
        const { supabase } = await import("@/lib/supabase/client");
        if (supabase && ch) void supabase.removeChannel(ch as Parameters<typeof supabase.removeChannel>[0]);
      })();
    };
  }, [loadUsers]);

  /**
   * The rows for the current page.
   *
   * Search, status and district are applied by the SERVER (see loadUsers) because
   * after an import of 10,000 users a page that fetched the first 500 and filtered
   * them in the browser would simply never show most people — and searching for one
   * of them would find nothing while looking like it worked. What remains here is the
   * plan filter, which lives in a different table and is resolved per page.
   */
  const filtered = users.filter((u) => planFilter === "all" || (u.plan ?? "free") === planFilter);

  async function setStatus(email: string, status: UserStatus, msg: string) {
    const target = users.find((u) => u.email === email);
    setUsers((list) => list.map((u) => (u.email === email ? { ...u, status } : u)));
    setSelected((sel) => (sel && sel.email === email ? { ...sel, status } : sel));

    if (target?.id) {
      try {
        const { supabase } = await import("@/lib/supabase/client");
        if (supabase) {
          const { error } = await supabase
            .from("profiles")
            .update({ account_status: status, updated_at: new Date().toISOString() })
            .eq("id", target.id);
          if (error) {
            // Revert optimistic if column/RLS blocks
            toast(error.message, "danger");
            void loadUsers();
            return;
          }
          void logAuditEvent({
            action: status === "banned" ? "User Banned" : status === "suspended" ? "User Suspended" : "User Status Updated",
            subjectType: "user",
            subjectId: target.id,
            oldValue: { status: target.status },
            newValue: { status },
          });
        }
      } catch {
        /* offline */
      }
    }
    toast(msg, status === "banned" || status === "suspended" ? "danger" : "success");
  }

  async function removeUser(email: string, mode: "soft" | "hard" = "soft", reason?: string) {
    const target = users.find((u) => u.email === email);
    if (!target?.id) {
      // Local-only staged row
      setUsers((list) => list.filter((u) => u.email !== email));
      setSelected(null);
      toast("Removed staged row (no Supabase id)", "info");
      return;
    }

    const { hardDeleteUserProfile, softDeleteUserProfile } = await import("@/lib/admin-users");
    const res =
      mode === "hard"
        ? await hardDeleteUserProfile(target.id, reason)
        : await softDeleteUserProfile(target.id, reason);

    if (!res.ok) {
      toast(res.error || "Could not delete user profile", "danger");
      return;
    }

    setUsers((list) => list.filter((u) => u.id !== target.id && u.email !== email));
    setSelected(null);
    toast(
      mode === "hard"
        ? `${target.name} profile removed (businesses kept)`
        : `${target.name} profile banned (businesses kept)`,
      "danger",
    );
  }

  /**
   * Exports every user matching the current filters — not the visible page.
   *
   * Now that the list is paginated, exporting `users` would silently produce a 100-row
   * file from a 10,000-user account, which is the kind of export people act on without
   * checking. So it pages through the whole result set. Columns match the import
   * template so an export can be edited and imported straight back.
   */
  async function exportCsv() {
    setExporting(true);
    try {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const PAGE = 1000;
      const all: Record<string, unknown>[] = [];
      const term = q.trim().replace(/[,()]/g, " ").trim();

      for (let from = 0; ; from += PAGE) {
        let sel = supabase
          .from("profiles")
          .select("name, email, phone, company, industry, city, district, account_status, trust_score, created_at")
          .order("created_at", { ascending: false })
          .range(from, from + PAGE - 1);
        if (term) {
          sel = sel.or(
            ["name", "email", "phone", "city", "district", "company", "handle"]
              .map((c) => `${c}.ilike.%${term}%`)
              .join(","),
          );
        }
        if (statusFilter !== "all") sel = sel.eq("account_status", statusFilter);
        if (districtFilter !== "all") sel = sel.eq("district", districtFilter);
        const { data, error } = await sel;
        if (error) {
          toast(error.message, "danger");
          return;
        }
        const batch = (data as Record<string, unknown>[] | null) ?? [];
        all.push(...batch);
        if (batch.length < PAGE) break;
      }

      const cell = (v: unknown) => (v == null ? "" : String(v));
      const rows: string[][] = all.map((r) => [
        cell(r.name),
        cell(r.email),
        cell(r.phone),
        cell(r.company),
        cell(r.industry),
        cell(r.city),
        cell(r.district),
        cell(r.account_status),
        cell(r.trust_score ?? 0),
        r.created_at ? String(r.created_at).slice(0, 10) : "",
      ]);
      download(
        `unikbiz-users-${all.length}.csv`,
        toCsv(
          ["name", "email", "phone", "business_name", "business_type", "city", "district", "status", "trust", "joined"],
          rows,
        ),
        "text/csv",
      );
      toast(`Exported ${all.length.toLocaleString("en-IN")} users`, "success");
    } finally {
      setExporting(false);
    }
  }

  if (selected) {
    return (
      <UserDetail
        user={selected}
        onBack={() => setSelected(null)}
        onStatus={setStatus}
        onDelete={removeUser}
        onUserPatched={(patch) => {
          setUsers((list) =>
            list.map((u) => (u.email === selected.email || (selected.id && u.id === selected.id) ? { ...u, ...patch } : u)),
          );
          setSelected((sel) => (sel ? { ...sel, ...patch } : sel));
        }}
      />
    );
  }

  const suspendedN = users.filter((u) => u.status === "suspended" || u.status === "banned").length;
  const withBiz = users.filter((u) => (u.businessCount ?? 0) > 0).length;

  return (
    <div className="space-y-4">
      <SectionHead
        title="User management"
        sub={
          loadingUsers
            ? "Loading…"
            : `${totalUsers.toLocaleString("en-IN")} user${totalUsers === 1 ? "" : "s"} match · showing ${filtered.length}`
        }
        actions={
          <>
            <button type="button" onClick={() => void loadUsers()} className={btn("soft", "sm")} disabled={loadingUsers}>
              <RefreshCw className={cn("size-3.5", loadingUsers && "animate-spin")} /> Refresh
            </button>
            <button type="button" onClick={() => setImportOpen(true)} className={btn("soft", "sm")}>
              <Upload className="size-3.5" /> Import
            </button>
            <button
              type="button"
              onClick={() => void exportCsv()}
              disabled={exporting}
              className={btn("soft", "sm", "disabled:opacity-40")}
            >
              <Download className="size-3.5" /> {exporting ? "Exporting…" : "Export"}
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {/* Total is the real total from Postgres; the rest are this page, and say so —
            a page count presented as an account total is worse than no number. */}
        <Kpi
          label="Users"
          value={loadingUsers ? "…" : totalUsers.toLocaleString("en-IN")}
          icon={Users}
          tone="brand"
        />
        <Kpi
          label="With businesses (page)"
          value={loadingUsers ? "…" : String(withBiz)}
          icon={Building2}
          tone="info"
        />
        <Kpi
          label="Suspended / banned (page)"
          value={loadingUsers ? "…" : String(suspendedN)}
          icon={Ban}
          tone="danger"
        />
        <Kpi
          label="Avg trust (page)"
          value={
            loadingUsers || !users.length
              ? "…"
              : String(Math.round(users.reduce((a, u) => a + u.trust, 0) / users.length))
          }
          icon={ShieldCheck}
          tone="success"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, email, role, phone, city, company…"
          className="input w-full sm:max-w-sm"
        />
        <div className="flex flex-wrap gap-1">
          {(["all", "active", "pending", "suspended", "banned"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize transition",
                statusFilter === f ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:bg-card-2/80",
              )}
            >
              {f === "all" ? "All" : f}
            </button>
          ))}
        </div>
        {districts.length > 0 && (
          <select
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            className="input w-auto py-1.5 text-[12px]"
            aria-label="Filter by district"
          >
            <option value="all">All districts</option>
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}
        <div className="flex flex-wrap gap-1">
          {(["all", "free", "pro", "max"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlanFilter(p)}
              className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize transition",
                planFilter === p ? "bg-ink text-card" : "bg-card-2 text-ink-2 hover:bg-card-2/80",
              )}
            >
              {p === "all" ? "Any plan" : p}
            </button>
          ))}
        </div>
      </div>

      {loadingUsers && users.length === 0 ? (
        <div className="py-16 text-center text-sm text-ink-3">Loading users…</div>
      ) : filtered.length === 0 ? (
        <div className="card p-10 text-center text-[13px] text-ink-3">
          {users.length === 0 ? "No profiles in Supabase yet." : "No users match your filters."}
        </div>
      ) : (
        <Table
          head={[
            "User",
            "Business type",
            "City / District",
            "Plan",
            "Businesses",
            "Trust",
            "AI uses",
            "Status",
            "Joined",
            "Actions",
          ]}
        >
          {filtered.map((u) => {
            const ai = u.id ? aiUsageMap[u.id] : undefined;
            const aiRequests = ai?.requests ?? 0;
            return (
              <tr
                key={u.id || u.email}
                className="cursor-pointer hover:bg-card-2/50"
                onClick={() => setSelected(u)}
              >
                <td className="px-4 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={u.name} src={u.avatarUrl} size={30} />
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{u.name}</p>
                      <p className="truncate text-[11px] text-ink-3">{u.email || "—"}</p>
                      {u.city || u.company ? (
                        <p className="truncate text-[10px] text-ink-3">
                          {[u.company, u.city].filter(Boolean).join(" · ")}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </td>
                <td className="px-4 py-2.5 text-ink-2">{u.businessType || <span className="text-ink-3">—</span>}</td>
                <td className="px-4 py-2.5">
                  {u.city || u.district ? (
                    <span className="flex flex-col">
                      <span className="text-ink-2">{u.city || "—"}</span>
                      {u.district && <span className="text-[11px] text-ink-3">{u.district}</span>}
                    </span>
                  ) : (
                    <span className="text-ink-3">—</span>
                  )}
                </td>
                <td className="px-4 py-2.5">
                  <PlanPill plan={u.plan} imported={u.planImported} />
                </td>
                <td className="px-4 py-2.5 font-semibold tabular-nums">{u.businessCount ?? 0}</td>
                <td className="px-4 py-2.5 font-semibold">{u.trust}</td>
                <td className="px-4 py-2.5">
                  {aiRequests > 0 ? (
                    <span className="inline-flex flex-col">
                      <span className="inline-flex items-center gap-1 text-[13px] font-bold text-ai">
                        <Sparkles className="size-3.5" />
                        {aiRequests.toLocaleString()}
                      </span>
                      {ai?.tokens ? (
                        <span className="text-[10px] text-ink-3">{ai.tokens.toLocaleString()} tok</span>
                      ) : null}
                    </span>
                  ) : (
                    <span className="text-[12px] text-ink-3">0</span>
                  )}
                </td>
                <td className="px-4 py-2.5">
                  <Pill tone={USER_PILL[u.status]}>{u.status}</Pill>
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 text-ink-3">{u.joined}</td>
                <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                  <div className="flex justify-end gap-1.5">
                    <button type="button" onClick={() => setSelected(u)} className={btn("soft", "sm")}>
                      View
                    </button>
                    {u.status === "pending" && (
                      <button
                        type="button"
                        onClick={() => void setStatus(u.email, "active", `${u.name} approved`)}
                        className={btn("primary", "sm")}
                      >
                        Approve
                      </button>
                    )}
                    {u.status !== "banned" && u.status !== "suspended" && (
                      <button
                        type="button"
                        onClick={() => void setStatus(u.email, "suspended", `${u.name} suspended`)}
                        aria-label="Suspend"
                        className={btn("soft", "sm")}
                      >
                        <Ban className="size-3.5 text-danger" />
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </Table>
      )}

      {totalUsers > USERS_PER_PAGE && (
        <div className="flex items-center justify-between gap-2 text-[12px]">
          <span className="text-ink-3">
            {(page * USERS_PER_PAGE + 1).toLocaleString("en-IN")}–
            {Math.min((page + 1) * USERS_PER_PAGE, totalUsers).toLocaleString("en-IN")} of{" "}
            {totalUsers.toLocaleString("en-IN")}
          </span>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0 || loadingUsers}
              className={btn("soft", "sm", "disabled:opacity-40")}
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => p + 1)}
              disabled={(page + 1) * USERS_PER_PAGE >= totalUsers || loadingUsers}
              className={btn("soft", "sm", "disabled:opacity-40")}
            >
              Next
            </button>
          </div>
        </div>
      )}

      <UserImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onDone={() => void loadUsers()}
      />
    </div>
  );
}

/* ============================== Marketplace =============================== */

function Marketplace() {
  const products = useStore((s) => s.products).length;
  const rfqs = useStore((s) => s.rfqs).length;
  return (
    <div className="space-y-4">
      <SectionHead title="Marketplace management" sub="Products, RFQs, orders, payments & counterfeit detection" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Live products" value={String(products)} delta="7%" up icon={Store} tone="warning" />
        <Kpi label="Open RFQs" value={String(rfqs)} delta="11%" up icon={FileText} tone="info" />
        <Kpi label="GMV (mo)" value="—" delta="12%" up icon={IndianRupee} tone="success" />
        <Kpi label="Counterfeit flags" value="0" icon={AlertTriangle} tone="danger" />
      </div>
      <div className="card p-6 text-center text-[13px] text-ink-3">No counterfeit or spam flags.</div>
    </div>
  );
}

/* ================================== CRM ================================== */

function Crm() {
  return (
    <div className="space-y-4">
      <SectionHead title="CRM" sub="Leads, customers, pipelines & follow-ups" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open leads" value="0" delta="8%" up icon={Users} tone="brand" />
        <Kpi label="Customers" value="0" icon={BadgeCheck} tone="success" />
        <Kpi label="Win rate" value="—" delta="2%" up icon={TrendingUp} tone="info" />
        <Kpi label="Follow-ups due" value="0" icon={Clock} tone="warning" />
      </div>
      <div className="grid gap-3 lg:grid-cols-4">
        {["New", "Qualified", "Proposal", "Won"].map((stage, i) => (
          <Panel key={stage} title={stage} sub="0 leads">
            <div className="space-y-2">
              {[].map((n: string) => (
                <div key={n} className="flex items-center gap-2 rounded-lg bg-card-2 px-2.5 py-1.5 text-[12px]">
                  <Avatar name={n} size={22} /> <span className="truncate">{n}</span>
                </div>
              ))}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}

/* ================================ Support ================================ */

function Support() {
  const PRI: Record<string, Tone> = { Low: "muted", Medium: "info", High: "warning", Urgent: "danger" };
  return (
    <div className="space-y-4">
      <SectionHead title="Support" sub="Tickets, SLA, macros & knowledge base" actions={<button onClick={() => toast("Opening live chat queue…", "info")} className={btn("soft", "sm")}><MessageCircle className="size-3.5" /> Live chat</button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open tickets" value="0" icon={MessageCircle} tone="warning" />
        <Kpi label="SLA met" value="—" delta="1%" up icon={CheckCircle2} tone="success" />
        <Kpi label="Avg first reply" value="—" icon={Clock} tone="info" />
        <Kpi label="CSAT" value="—" icon={Activity} tone="brand" />
      </div>
      <Table head={["Ticket", "Subject", "User", "Priority", "SLA", "Status"]}>
        {TICKETS.map((t) => (
          <tr key={t.id}>
            <td className="whitespace-nowrap px-4 py-2.5 font-mono text-[12px] font-semibold">{t.id}</td>
            <td className="px-4 py-2.5">{t.subject}</td>
            <td className="whitespace-nowrap px-4 py-2.5 text-ink-2">{t.user}</td>
            <td className="px-4 py-2.5"><Pill tone={PRI[t.priority]}>{t.priority}</Pill></td>
            <td className="whitespace-nowrap px-4 py-2.5 text-ink-3">{t.sla}</td>
            <td className="px-4 py-2.5"><Pill tone={t.status === "Resolved" ? "success" : t.status === "Pending" ? "warning" : "danger"}>{t.status}</Pill></td>
          </tr>
        ))}
      </Table>
    </div>
  );
}

/* ================================= Logs ================================== */

/**
 * Audit logs — real rows, searchable and genuinely exportable.
 *
 * Was `AUDIT_LOG.map(...)` over `export const AUDIT_LOG = []`, so the table was
 * permanently empty, and Export called toast("Logs exported (CSV)") without
 * writing a file — a control that reported success while doing nothing. The table
 * had 130 rows the whole time.
 */
const AUDIT_PAGE = 50;

function Logs() {
  const [rows, setRows] = useState<AuditRowLive[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    // Debounced so typing in the search box does not fire a query per keystroke.
    const t = window.setTimeout(() => {
      fetchAuditLogs(AUDIT_PAGE, page * AUDIT_PAGE, q)
        .then((res) => {
          if (cancelled) return;
          setRows(res.rows ?? []);
          setTotal(res.total ?? 0);
          setErr(null);
        })
        .catch((e: Error) => !cancelled && setErr(e.message))
        .finally(() => !cancelled && setBusy(false));
    }, q ? 300 : 0);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [page, q]);

  const pages = Math.max(1, Math.ceil(total / AUDIT_PAGE));

  /** Colour by action prefix — the table has no `kind` column, the action is dotted. */
  const toneFor = (action: string): Tone => {
    if (/delete|remove|ban|suspend/i.test(action)) return "danger";
    if (/approve|verify|grant/i.test(action)) return "success";
    if (/login|logout|session|security/i.test(action)) return "info";
    if (/payment|refund|plan/i.test(action)) return "warning";
    return "muted";
  };

  return (
    <div className="space-y-4">
      <SectionHead
        title="Audit logs"
        sub={`${total} recorded event${total === 1 ? "" : "s"} — immutable`}
        actions={
          <>
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
              placeholder="Search action, actor, subject…"
              className="rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12px] outline-none focus:border-brand"
            />
            <button
              onClick={() => {
                if (!rows.length) {
                  toast("Nothing to export on this page", "info");
                  return;
                }
                downloadCsv(`unikbiz-audit-p${page + 1}-${new Date().toISOString().slice(0, 10)}.csv`,
                  auditCsv(rows));
                toast(`Exported ${rows.length} rows`, "success");
              }}
              className={btn("soft", "sm")}
            >
              <Download className="size-3.5" /> Export
            </button>
          </>
        }
      />

      {err && <PanelError message={err} />}

      {busy && !rows.length ? (
        <div className="card h-64 animate-pulse bg-card-2" />
      ) : !rows.length ? (
        <EmptyState
          icon={FileText}
          title={q ? "No matching events" : "No audit events yet"}
          description={q ? "Try a different search term." : "Staff actions will appear here as they happen."}
        />
      ) : (
        <>
          <Table head={["Time", "Actor", "Action", "Subject", "Where", "Type"]}>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap px-4 py-2.5 text-ink-3" title={a.created_at}>
                  {ago(a.created_at)}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 font-semibold">{a.actor}</td>
                <td className="px-4 py-2.5">{a.action}</td>
                <td className="px-4 py-2.5 text-ink-2">{a.subject_type ?? "—"}</td>
                <td className="whitespace-nowrap px-4 py-2.5 text-[11px] text-ink-3">
                  {a.path ?? "—"}
                  {a.device ? ` · ${a.device}` : ""}
                </td>
                <td className="px-4 py-2.5">
                  {a.rolled_back ? (
                    <Pill tone="warning">rolled back</Pill>
                  ) : (
                    <Pill tone={toneFor(a.action)}>{a.action.split(".")[0]}</Pill>
                  )}
                </td>
              </tr>
            ))}
          </Table>

          {pages > 1 && (
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-ink-3">
                Page {page + 1} of {pages}
              </span>
              <div className="flex gap-2">
                <button
                  disabled={page === 0 || busy}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className={btn("soft", "sm")}
                >
                  Previous
                </button>
                <button
                  disabled={page + 1 >= pages || busy}
                  onClick={() => setPage((p) => p + 1)}
                  className={btn("soft", "sm")}
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* =============================== Analytics =============================== */

/* Analytics moved to ./analytics-admin — real reach, cohort retention, activity
   heatmap and content performance. The version that lived here was fabricated: a
   funnel hardcoded to 100k/46k/34k/21k/9.1k on a 14-user platform, em-dash KPIs
   wearing invented deltas, and a chart bound to twelve literal zeros. */

/* ================================== AI =================================== */

/* ================================ Finance ================================ */

function Finance() {
  return <MonetizationAdmin />;
}

function FinRevenue() {
  const TXN: Record<string, Tone> = { Success: "success", Refunded: "muted", Failed: "danger", Disputed: "warning" };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="MRR" value="—" delta="4.8%" up icon={Wallet} tone="success" />
        <Kpi label="Settlements (mo)" value="—" icon={IndianRupee} tone="info" />
        <Kpi label="Refunds" value="—" icon={RefreshCw} tone="warning" />
        <Kpi label="Disputes" value="0" icon={AlertTriangle} tone="danger" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Revenue by plan">
          <Table head={["Plan", "Price", "Subscribers", "MRR"]}>
            {PLANS.map((p) => (
              <tr key={p.name}>
                <td className="px-4 py-2.5 font-semibold">{p.name}</td>
                <td className="px-4 py-2.5 text-ink-2">{p.price}</td>
                <td className="px-4 py-2.5">{p.subs}</td>
                <td className="px-4 py-2.5 font-semibold">{p.mrr}</td>
              </tr>
            ))}
          </Table>
        </Panel>
        <Panel title="Recent transactions" action={<button onClick={() => toast("GST report exported", "success")} className={btn("soft", "sm")}><Download className="size-3.5" /> GST report</button>}>
          <Table head={["ID", "User", "Amount", "Status"]}>
            {TRANSACTIONS.map((t) => (
              <tr key={t.id}>
                <td className="px-4 py-2.5 font-mono text-[11px]">{t.id}</td>
                <td className="px-4 py-2.5 text-ink-2">{t.user}</td>
                <td className="px-4 py-2.5 font-semibold">{t.amount}</td>
                <td className="px-4 py-2.5"><Pill tone={TXN[t.status]}>{t.status}</Pill></td>
              </tr>
            ))}
          </Table>
        </Panel>
      </div>
    </div>
  );
}

/* Admin edits plan pricing — flows straight to the consumer /pricing & checkout. */
function FinPlans() {
  const prices = useStore((s) => s.planPrices);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 rounded-xl bg-ai/5 px-3 py-2 text-[12px] text-ink-2">
        <Sparkles className="size-4 shrink-0 text-ai" /> Edits publish instantly to the consumer pricing page and checkout.
      </div>
      {CATALOG.map((plan) => (
        <PlanEditor key={plan.id} id={plan.id} name={plan.name} tagline={plan.tagline} aiCredits={plan.aiCredits} storage={plan.storage} monthly={prices[plan.id].monthly} yearly={prices[plan.id].yearly} />
      ))}
    </div>
  );
}

function PlanEditor({ id, name, tagline, aiCredits, storage, monthly, yearly }: { id: PlanId; name: string; tagline: string; aiCredits: string; storage: string; monthly: number | null; yearly: number | null }) {
  const custom = monthly === null;
  const [m, setM] = useState(monthly ?? 0);
  const [y, setY] = useState(yearly ?? 0);
  const dirty = m !== (monthly ?? 0) || y !== (yearly ?? 0);
  return (
    <div className="card flex flex-wrap items-center gap-4 p-4">
      <div className="min-w-40 flex-1">
        <p className="text-[13px] font-bold">{name}</p>
        <p className="text-[11px] text-ink-3">{tagline}</p>
        <p className="mt-1 text-[11px] text-ink-3">{aiCredits} AI · {storage}</p>
      </div>
      {custom ? (
        <Pill tone="muted">Custom / contact sales</Pill>
      ) : (
        <>
          <label className="text-[12px] font-semibold text-ink-2">
            <span className="mb-1 block text-[11px] text-ink-3">₹ / month</span>
            <input type="number" value={m} onChange={(e) => setM(Number(e.target.value))} className="input h-9 w-28" />
          </label>
          <label className="text-[12px] font-semibold text-ink-2">
            <span className="mb-1 block text-[11px] text-ink-3">₹ / year</span>
            <input type="number" value={y} onChange={(e) => setY(Number(e.target.value))} className="input h-9 w-28" />
          </label>
          <button onClick={() => updatePlanPrice(id, m, y)} disabled={!dirty} className={btn("primary", "sm", "disabled:opacity-40")}>Save</button>
        </>
      )}
    </div>
  );
}

function FinCoupons() {
  const coupons = useStore((s) => s.coupons);
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "flat">("percent");
  const [value, setValue] = useState(20);
  const [appliesTo, setAppliesTo] = useState<PlanId | "all">("all");

  function create() {
    if (!code.trim()) return;
    addCoupon({ code: code.trim().toUpperCase(), kind, value, appliesTo, active: true, uses: 0, maxUses: null, expiry: "No expiry" });
    setCode("");
  }

  return (
    <div className="space-y-3">
      <Panel title="Create a coupon" sub="Discount any plan — percentage or flat ₹ off">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Code</span>
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="FESTIVE25" className="input h-9 w-36 uppercase" />
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Type</span>
            <select value={kind} onChange={(e) => setKind(e.target.value as "percent" | "flat")} className="input h-9 w-28">
              <option value="percent">% off</option>
              <option value="flat">₹ off</option>
            </select>
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Value</span>
            <input type="number" value={value} onChange={(e) => setValue(Number(e.target.value))} className="input h-9 w-24" />
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Applies to</span>
            <select value={appliesTo} onChange={(e) => setAppliesTo(e.target.value as PlanId | "all")} className="input h-9 w-36">
              <option value="all">All plans</option>
              {PLAN_ORDER.map((p) => <option key={p} value={p}>{getPlan(p).name}</option>)}
            </select>
          </label>
          <button onClick={create} disabled={!code.trim()} className={btn("primary", "sm", "disabled:opacity-40")}><Plus className="size-3.5" /> Create</button>
        </div>
      </Panel>

      <div className="space-y-2">
        {coupons.map((c) => (
          <div key={c.code} className="card flex flex-wrap items-center gap-3 p-3.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand"><Tag className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 font-mono text-[13px] font-bold">{c.code} <Pill tone={c.active ? "success" : "muted"}>{c.active ? "Active" : "Off"}</Pill></p>
              <p className="text-[11px] text-ink-3">{couponLabel(c)} · {c.appliesTo === "all" ? "All plans" : getPlan(c.appliesTo).name} · {c.uses}{c.maxUses ? `/${c.maxUses}` : ""} uses · {c.expiry}</p>
            </div>
            <button onClick={() => toggleCoupon(c.code)} role="switch" aria-checked={c.active} className={cn("relative h-6 w-11 shrink-0 rounded-full transition", c.active ? "bg-brand" : "bg-card-2")}>
              <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-soft transition-all", c.active ? "left-[22px]" : "left-0.5")} />
            </button>
            <button onClick={() => deleteCoupon(c.code)} aria-label="Delete" className={btn("soft", "sm")}><Trash2 className="size-3.5 text-danger" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

function FinComps() {
  const comps = useStore((s) => s.comps);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [plan, setPlan] = useState<PlanId>("pro");
  const [months, setMonths] = useState(12);

  function grant() {
    if (!name.trim() || !email.trim()) return;
    grantComp({ name: name.trim(), email: email.trim(), plan, months, reason: "Granted by admin" });
    setName("");
    setEmail("");
  }

  return (
    <div className="space-y-3">
      <Panel title="Grant complimentary membership" sub="Give partners, mentors or VIPs a paid plan for free">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className="input h-9 w-40" />
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Email</span>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.in" className="input h-9 w-48" />
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Plan</span>
            <select value={plan} onChange={(e) => setPlan(e.target.value as PlanId)} className="input h-9 w-36">
              {PLAN_ORDER.filter((p) => p !== "free").map((p) => <option key={p} value={p}>{getPlan(p).name}</option>)}
            </select>
          </label>
          <label className="text-[11px] text-ink-3">
            <span className="mb-1 block">Months</span>
            <input type="number" value={months} onChange={(e) => setMonths(Number(e.target.value))} className="input h-9 w-20" />
          </label>
          <button onClick={grant} disabled={!name.trim() || !email.trim()} className={btn("primary", "sm", "disabled:opacity-40")}><Gift className="size-3.5" /> Grant</button>
        </div>
      </Panel>

      <div className="card divide-y divide-line overflow-hidden">
        {comps.map((c) => (
          <div key={c.email} className="flex items-center gap-3 p-3.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gold/10 text-gold"><Gift className="size-4" /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold">{c.name}</p>
              <p className="truncate text-[11px] text-ink-3">{c.email} · {c.reason}</p>
            </div>
            <Pill tone="brand">{getPlan(c.plan).name} · {c.months}mo</Pill>
            <button onClick={() => revokeComp(c.email)} className={btn("soft", "sm")}>Revoke</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function FinGateways() {
  const [live, setLive] = useState(true);
  const [methods, setMethods] = useState<Record<string, boolean>>({ UPI: true, Card: true, "Net Banking": true, Wallets: true, "Google Pay": true });
  const gateways = [
    { name: "Razorpay", category: "Primary · India", connected: true, icon: IndianRupee },
    { name: "Stripe", category: "International", connected: false, icon: Landmark },
  ];
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {gateways.map((g) => {
          const Icon = g.icon;
          return (
            <div key={g.name} className="card p-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-10 items-center justify-center rounded-xl bg-card-2 text-ink-2"><Icon className="size-5" /></span>
                  <div><p className="text-[13px] font-bold">{g.name}</p><p className="text-[11px] text-ink-3">{g.category}</p></div>
                </div>
                <Pill tone={g.connected ? "success" : "muted"}>{g.connected ? "Connected" : "Not connected"}</Pill>
              </div>
              {g.connected && (
                <div className="mt-3 space-y-2">
                  <div className="flex items-center gap-2 rounded-lg bg-card-2 px-3 py-2 font-mono text-[12px]"><Lock className="size-3.5 text-ink-3" /><span className="flex-1 truncate">key_{live ? "live" : "test"}_••••••••4821</span></div>
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-semibold">{live ? "Live mode" : "Test mode"}</span>
                    <button onClick={() => { setLive((v) => !v); toast(`Razorpay switched to ${live ? "test" : "live"} mode`, "info"); }} role="switch" aria-checked={live} className={cn("relative h-6 w-11 rounded-full transition", live ? "bg-success" : "bg-card-2")}>
                      <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-soft transition-all", live ? "left-[22px]" : "left-0.5")} />
                    </button>
                  </div>
                </div>
              )}
              <button onClick={() => toast(g.connected ? `${g.name} settings saved` : `${g.name} connected`, "success")} className={btn(g.connected ? "soft" : "primary", "sm", "mt-3 w-full")}>
                {g.connected ? "Save settings" : "Connect"}
              </button>
            </div>
          );
        })}
      </div>

      <Panel title="Payment methods" sub="Toggle what customers can pay with">
        <div className="flex flex-wrap gap-2">
          {Object.keys(methods).map((label) => (
            <button
              key={label}
              onClick={() => { setMethods((s) => ({ ...s, [label]: !s[label] })); }}
              className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition", methods[label] ? "border-brand bg-brand/5 text-brand" : "border-line text-ink-3")}
            >
              {label === "UPI" || label === "Google Pay" ? <Smartphone className="size-3.5" /> : label === "Card" ? <ShieldCheck className="size-3.5" /> : label === "Net Banking" ? <Landmark className="size-3.5" /> : <Wallet className="size-3.5" />}
              {label}
            </button>
          ))}
        </div>
      </Panel>

      <Panel title="Tax & compliance">
        <div className="grid gap-3 sm:grid-cols-3 text-[12px]">
          <label className="text-[11px] text-ink-3"><span className="mb-1 block">Platform GSTIN</span><input defaultValue="" className="input h-9 w-full" /></label>
          <label className="text-[11px] text-ink-3"><span className="mb-1 block">GST rate</span><input defaultValue="" className="input h-9 w-full" /></label>
          <label className="text-[11px] text-ink-3"><span className="mb-1 block">Invoice prefix</span><input defaultValue="" className="input h-9 w-full" /></label>
        </div>
        <button onClick={() => toast("Tax settings saved", "success")} className={btn("soft", "sm", "mt-3")}>Save tax settings</button>
      </Panel>
    </div>
  );
}

/* ============================= Notifications ============================= */

function Notifications() {
  const channels = [
    { icon: Bell, label: "Push", sent: "1.2M", rate: "42%" },
    { icon: Mail, label: "Email", sent: "840k", rate: "31%" },
    { icon: Smartphone, label: "SMS", sent: "120k", rate: "—" },
    { icon: MessageCircle, label: "WhatsApp", sent: "410k", rate: "68%" },
  ];
  return (
    <div className="space-y-4">
      <SectionHead title="Notification center" sub="Campaigns, templates & scheduling across channels" actions={<button onClick={() => toast("Draft campaign created", "success")} className={btn("primary", "sm")}><Megaphone className="size-3.5" /> New campaign</button>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {channels.map((c) => {
          const Icon = c.icon;
          return (
            <Panel key={c.label}>
              <div className="flex items-center gap-2"><Icon className="size-4 text-brand" /> <span className="text-[13px] font-bold">{c.label}</span></div>
              <p className="mt-2 text-lg font-extrabold">{c.sent}</p>
              <p className="text-[11px] text-ink-3">sent · {c.rate} open</p>
            </Panel>
          );
        })}
      </div>
      <Panel title="Compose broadcast">
        <textarea placeholder="Write an announcement to send across channels…" className="min-h-24 w-full resize-y rounded-xl border border-line bg-card p-3 text-[13px] outline-none placeholder:text-ink-3 focus:border-brand/40" />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {["Push", "Email", "WhatsApp"].map((c) => <Pill key={c} tone="brand">{c}</Pill>)}
          <button type="button" onClick={() => toast("No recipients yet — audience is empty", "info")} className={btn("primary", "sm", "ml-auto")}><Send className="size-3.5" /> Schedule</button>
        </div>
      </Panel>
    </div>
  );
}

/* ============================== Feature Flags =========================== */

function Flags() {
  const [flags, setFlags] = useState(FEATURE_FLAGS);
  // The demo-data toggle and its force-reset effect are gone — there is no mock
  // content left to merge, so there is nothing to guard against.

  function toggle(key: string) {
    setFlags((list) => list.map((f) => (f.key === key ? { ...f, enabled: !f.enabled } : f)));
    const f = flags.find((x) => x.key === key);
    toast(`${f?.label} ${f?.enabled ? "disabled" : "enabled"}`, "info");
  }
  return (
    <div className="space-y-4">
      <SectionHead title="Feature flags" sub="Enable, disable, and roll out features without a deploy" />

      <div className="card flex flex-wrap items-center gap-3 border border-success/30 bg-success/5 p-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-success/10 text-success">
          <Database className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[13px] font-bold">
            Data source
            <Pill tone="success">Real data only</Pill>
          </p>
          <p className="text-[11px] text-ink-3">
            Mock and local demo content are disabled. Admin user: unikbizpro@gmail.com only in the console seed.
          </p>
        </div>
      </div>
      <div className="space-y-2">
        {flags.map((f) => (
          <div key={f.key} className="card flex flex-wrap items-center gap-3 p-3.5">
            <Flag className={cn("size-4 shrink-0", f.enabled ? "text-success" : "text-ink-3")} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-[13px] font-bold">{f.label} <Pill tone={f.env === "GA" ? "success" : f.env === "Dev" ? "muted" : "warning"}>{f.env}</Pill></p>
              <p className="text-[11px] text-ink-3">{f.desc}</p>
            </div>
            <div className="hidden w-40 items-center gap-2 sm:flex">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-card-2"><div className={cn("h-full rounded-full", f.enabled ? "bg-brand" : "bg-ink-3/40")} style={{ width: `${f.rollout}%` }} /></div>
              <span className="w-9 text-right text-[11px] font-semibold text-ink-3">{f.rollout}%</span>
            </div>
            <button
              onClick={() => toggle(f.key)}
              role="switch"
              aria-checked={f.enabled}
              className={cn("relative h-6 w-11 shrink-0 rounded-full transition", f.enabled ? "bg-brand" : "bg-card-2")}
            >
              <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-soft transition-all", f.enabled ? "left-[22px]" : "left-0.5")} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================================ Reports =============================== */

function Reports() {
  const reports = ["User report", "Business report", "Marketplace report", "Revenue report", "AI usage report", "Community report", "Learning report", "Security report"];
  return (
    <div className="space-y-4">
      <SectionHead title="Reports" sub="Generate and export any slice — PDF, Excel or CSV" />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {reports.map((r) => (
          <Panel key={r} title={r} sub="Updated hourly">
            <div className="flex gap-2">
              {["PDF", "Excel", "CSV"].map((fmt) => (
                <button key={fmt} onClick={() => toast(`${r} exported (${fmt})`, "success")} className={btn("soft", "sm")}><Download className="size-3.5" /> {fmt}</button>
              ))}
            </div>
          </Panel>
        ))}
      </div>
    </div>
  );
}

/* =============================== Database ================================= */

function DatabaseSection() {
  return (
    <div className="space-y-4">
      <SectionHead
        title="Database"
        sub="PostgreSQL-first architecture — built once to scale forever. Every table has RLS."
        actions={<button onClick={() => toast("Schema lives in supabase/migrations + docs/DATABASE.md", "info")} className={btn("soft", "sm")}><Database className="size-3.5" /> Schema</button>}
      />
      <Tabs
        items={[
          { id: "overview", label: "Overview", content: <DbOverview /> },
          { id: "schema", label: "Schema", content: <DbSchema /> },
          { id: "services", label: "Services", content: <DbServices /> },
          { id: "ops", label: "Ops & scaling", content: <DbOps /> },
        ]}
      />
    </div>
  );
}

function DbOverview() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Engine" value="—" icon={Database} tone="brand" />
        <Kpi label="Database size" value="—" icon={HardDrive} tone="info" />
        <Kpi label="Connections" value="—" icon={Server} tone="success" />
        <Kpi label="Cache hit" value="—" icon={Zap} tone="success" />
        <Kpi label="Replication lag" value="—" icon={GitBranch} tone="success" />
        <Kpi label="Queries / sec" value="—" icon={Gauge} tone="brand" />
        <Kpi label="Slow queries (24h)" value="0" icon={Clock} tone="warning" />
        <Kpi label="Deadlocks" value="0" icon={ShieldCheck} tone="success" />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Query latency" sub="Not instrumented" className="lg:col-span-2">
          {/* Was twelve invented numbers drawn as a p50 series. Postgres does not
              retain per-window latency without pg_stat_statements sampling, so this
              says so rather than showing a shape that means nothing. */}
          <div className="grid h-36 place-items-center text-[12px] text-ink-3">
            Per-window query latency is not collected yet.
          </div>
        </Panel>
        <Panel title="Performance goals">
          <div className="space-y-2">
            {PERF_GOALS.map((g) => (
              <div key={g.label} className="flex items-center justify-between rounded-lg bg-card-2 px-3 py-2 text-[12px]">
                <span className="font-semibold">{g.label}</span>
                <span className="flex items-center gap-2"><span className="text-ink-3">{g.target}</span><Pill tone="success">{g.now}</Pill></span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

function DbSchema() {
  return (
    <div className="space-y-4">
      <Panel title="Largest tables" sub="Rows & on-disk size">
        <Table head={["Table", "Rows", "Size", "Partition", "RLS"]}>
          {DB_TABLES.map((t) => (
            <tr key={t.name}>
              <td className="px-4 py-2.5 font-mono text-[12px] font-semibold">{t.name}</td>
              <td className="px-4 py-2.5">{t.rows}</td>
              <td className="px-4 py-2.5">{t.size}</td>
              <td className="px-4 py-2.5">{t.part === "—" ? <span className="text-ink-3">—</span> : <Pill tone="info">{t.part}</Pill>}</td>
              <td className="px-4 py-2.5"><Pill tone="success"><CheckCircle2 className="size-3" /> On</Pill></td>
            </tr>
          ))}
        </Table>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Index strategy">
          <div className="flex flex-wrap gap-1.5">
            {INDEX_KINDS.map((i) => <Pill key={i} tone="muted">{i}</Pill>)}
          </div>
        </Panel>
        <Panel title="Every record carries" sub="Multi-tenant + soft delete + audit">
          <div className="flex flex-wrap gap-1.5">
            {["id (UUID v7)", "organization_id", "owner_id", "created_by", "updated_by", "deleted_at", "status", "visibility", "metadata", "version"].map((c) => (
              <Pill key={c} tone="brand">{c}</Pill>
            ))}
          </div>
        </Panel>
      </div>
      <div className="card flex items-center gap-3 border-success/20 bg-success/5 p-4">
        <ShieldCheck className="size-5 shrink-0 text-success" />
        <p className="text-[13px] text-ink-2"><b className="font-bold">Row-Level Security on every table</b> — organization, business, role and user policies. The API only ever returns rows the caller may see.</p>
      </div>
    </div>
  );
}

function DbServices() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {DB_SERVICES.map((s) => (
        <div key={s.name} className="card p-4">
          <div className="flex items-center justify-between">
            <span className="flex size-10 items-center justify-center rounded-xl bg-card-2 text-ink-2"><Database className="size-5" /></span>
            <Pill tone={s.status === "Healthy" ? "success" : "muted"}>{s.status}</Pill>
          </div>
          <p className="mt-2.5 text-[13px] font-bold">{s.name}</p>
          <p className="text-[11px] font-semibold text-ink-3">{s.role}</p>
          <p className="mt-1 text-[11px] text-ink-3">{s.detail}</p>
        </div>
      ))}
    </div>
  );
}

function DbOps() {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Backups & recovery">
          <div className="space-y-2">
            {[
              { label: "Hourly WAL archiving", icon: RefreshCw },
              { label: "Daily full backup", icon: Database },
              { label: "Weekly snapshot · monthly archive", icon: HardDrive },
              { label: "Point-in-time recovery (PITR)", icon: Clock },
              { label: "Cross-region replication", icon: GitBranch },
            ].map((b) => {
              const Icon = b.icon;
              return (
                <div key={b.label} className="flex items-center gap-2.5 rounded-lg bg-card-2 px-3 py-2 text-[12px]">
                  <Icon className="size-4 shrink-0 text-ink-3" /><span className="flex-1">{b.label}</span><CheckCircle2 className="size-4 text-success" />
                </div>
              );
            })}
          </div>
        </Panel>
        <Panel title="Partitioning" sub="Large tables split for speed & retention">
          <Table head={["Table", "Strategy"]}>
            {PARTITIONS.map((p) => (
              <tr key={p.table}>
                <td className="px-4 py-2.5 font-mono text-[12px] font-semibold">{p.table}</td>
                <td className="px-4 py-2.5 text-ink-2">{p.by}</td>
              </tr>
            ))}
          </Table>
        </Panel>
      </div>

      <Panel title="Scaling plan" sub="Optimise for tomorrow's growth, never today's traffic">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
          {SCALING.map((s, i) => (
            <div key={s.at} className="flex flex-1 items-center gap-2">
              <div className={cn("flex-1 rounded-xl border p-3 text-center", s.current ? "border-brand bg-brand/5" : "border-line")}>
                <p className="text-[13px] font-extrabold">{s.at}</p>
                <p className="text-[11px] text-ink-3">{s.plan}</p>
                {s.current && <Pill tone="brand" >You are here</Pill>}
              </div>
              {i < SCALING.length - 1 && <Layers className="hidden size-4 shrink-0 text-ink-3 sm:block" />}
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Observability">
        <div className="flex flex-wrap gap-1.5">
          {["Slow queries", "Locks", "Deadlocks", "Replication", "Connections", "Storage", "Vacuum", "Cache hit", "Index bloat"].map((o) => (
            <Pill key={o} tone="muted"><Gauge className="size-3" /> {o}</Pill>
          ))}
        </div>
      </Panel>
    </div>
  );
}
