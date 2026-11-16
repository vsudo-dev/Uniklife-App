"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LucideIcon } from "@/components/ui/icons";
import {
  Activity,
  AlertTriangle,
  Ban,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Clock,
  Database,
  Download,
  GitBranch,
  Layers,
  FileText,
  Gauge,
  Gift,
  HardDrive,
  IndianRupee,
  Lock,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  TrendingUp,
  Undo2,
  Upload,
  Users,
  UsersRound,
  Wallet,
  Webhook,
  Zap,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { StorageSection } from "@/components/admin/storage-settings";
import { AnalyticsConnectionsAdmin } from "@/components/admin/analytics-connections-admin";
import { Tabs } from "@/components/ui/tabs";
import {
  addCoupon,
  deleteCoupon,
  revokeComp,
  toast,
  toggleCoupon,
  updatePlanPrice,
  useStore,
} from "@/lib/store";
import { refetchNow } from "@/lib/supabase/live";
import { cn } from "@/lib/utils";
import { toCsv } from "@/lib/csv";
import {
  DB_SERVICES,
  DB_TABLES,
  INDEX_KINDS,
  PARTITIONS,
  PERF_GOALS,
  SCALING,
  TICKETS,
  TRANSACTIONS,
  type AdminUser,
  type UserStatus,
} from "./data";
import { UsersAdmin } from "./users-admin";
import { BatchesAdmin } from "./batches-admin";
import { SpecialProgrammesAdmin } from "./special-programmes-admin";
import { CommunityAdmin } from "./community-admin";
import { MessagingAdmin } from "./messaging-admin";
import { BusinessesAdmin } from "./businesses-admin";
import { ModerationAdmin } from "./moderation-admin";
import { MobileConfigSection } from "./mobile-config";
import { AiAdmin } from "./ai-admin";
import { AnalyticsAdmin } from "./analytics-admin";
import { CmsAdmin } from "./cms-admin";
import { BrandingAdmin } from "./branding-admin";
import { SeoAdmin } from "./seo-admin";
import { CommunicationsAdmin } from "./communications-admin";
import { EmailStudio } from "./email-studio";
import { NotificationsAdmin } from "./notifications-admin";
import { MonetizationAdmin } from "./monetization-admin";
import { PaymentsAdmin } from "./payments-admin";
import { IntegrationsAdmin } from "./integrations-admin";
import { AutomationsAdmin } from "./automations-admin";
import { PlanFeaturesAdmin } from "./plan-features-admin";
import { JourneyTag } from "@/components/profile/journey-rail";
import { parseJourney, type JourneyKey } from "@/lib/uniklife";
import { ReferralsAdmin } from "./referrals-admin";
import { SECURITY_LEVELS } from "./data";
import { LmsAdmin } from "./lms-admin";
import { TrackerAdmin } from "./tracker-admin";
import { EventsAdmin } from "./events-admin";
import { StaffAdmin, StaffSessionsPanel } from "./staff-admin";
import { SecurityAdmin } from "./security-admin";
import { DevicesStreamingAdmin } from "./security/devices-streaming-admin";
import { PartnerSyncAdmin } from "./partner-sync-admin";
import { SupportAdmin } from "./support-admin";
import { CrmAdmin } from "./crm-admin";
import { ReportsAdmin } from "./reports-admin";
import { useStaffAccess } from "./staff-access";
import { slugPermissions } from "@/lib/platform-rbac";
import { ADMIN_ITEMS, visibleTabs } from "./nav";
import { DistrictIconsAdmin } from "./district-icons-admin";
import { FeedPromoAdmin } from "./feed-promo-admin";
import { LmsXpSettings } from "./lms-xp-settings";
import { rollbackAudit } from "@/lib/platform-staff-ops";
import { confirmDialog } from "@/lib/confirm";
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
    const need = slugPermissions(slug).join("” or “");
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

/**
 * A section that merges several former top-level screens onto one page.
 *
 * The tab strip is built from the nav, filtered by permission, so a viewer sees
 * only the parts they are entitled to — merging the pages must not merge the
 * grants. `panels` supplies the body for each tab id; a tab with no panel is
 * dropped rather than rendering an empty shell.
 *
 * `urlKey="tab"` keeps the open tab in the address bar, which is also what the
 * redirects from the old slugs land on (`/admin/logs` → `/admin/security?section=audit`).
 */
function MergedSection({
  slug,
  sub,
  panels,
}: {
  slug: string;
  /** Kept for the call sites; the section name is shown by the breadcrumb in the header now. */
  title?: string;
  sub: string;
  panels: Record<string, React.ReactNode>;
}) {
  const { can } = useStaffAccess();
  const items = visibleTabs(slug, can)
    .filter((t) => panels[t.id] !== undefined)
    .map((t) => ({ id: t.id, label: t.label, content: panels[t.id] }));

  if (!items.length) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Nothing here for you"
        description="You can open this section, but none of its areas match your permissions."
      />
    );
  }

  // One remaining tab is not a choice — show the panel without a strip.
  if (items.length === 1) {
    return (
      <div className="space-y-4">
        <p className="text-[13px] text-ink-3">{sub}</p>
        {items[0].content}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-[13px] text-ink-3">{sub}</p>
      <Tabs urlKey="section" items={items} />
    </div>
  );
}

/* ============================== registry ================================== */

export function AdminSection({ slug }: { slug: string }) {
  let body: React.ReactNode;
  switch (slug) {
    case "":
      body = (
        <MergedSection
          slug=""
          title="Overview"
          sub="The platform at a glance, its analytics, and exports"
          panels={{ overview: <Overview />, analytics: <AnalyticsAdmin />, reports: <ReportsAdmin /> }}
        />
      );
      break;

    case "people":
      body = (
        <MergedSection
          slug="people"
          title="People"
          sub="Members, batches and plans, special programmes, the staff who run the platform, and the CRM"
          panels={{ members: <UsersAdmin />, batches: <BatchesAdmin />, programmes: <SpecialProgrammesAdmin />, staff: <StaffAdmin />, crm: <CrmAdmin /> }}
        />
      );
      break;

    case "community":
      body = (
        <MergedSection
          slug="community"
          title="Community"
          sub="Communities, their groups and channels, moderation and support"
          panels={{
            communities: <CommunityAdmin />,
            groups: <MessagingAdmin />,
            moderation: <ModerationAdmin />,
            support: <SupportAdmin />,
          }}
        />
      );
      break;

    case "business":
      body = (
        <MergedSection
          slug="business"
          title="Business & Directory"
          sub="Businesses, and how the directory presents them"
          panels={{ businesses: <BusinessesAdmin />, "district-icons": <DistrictIconsAdmin /> }}
        />
      );
      break;

    case "learning":
      body = (
        <MergedSection
          slug="learning"
          title="Learning & Events"
          sub="Courses, member progression, the VKM tracker and events"
          panels={{
            courses: <LmsAdmin />,
            progression: <Progression />,
            tracker: <TrackerAdmin />,
            events: <EventsAdmin />,
          }}
        />
      );
      break;

    case "content":
      body = (
        <MergedSection
          slug="content"
          title="Content & Engagement"
          sub="Pages, the home feed showcase and search presence"
          panels={{ cms: <CmsAdmin />, showcase: <FeedPromoAdmin />, seo: <SeoAdmin /> }}
        />
      );
      break;

    case "communications":
      body = (
        <MergedSection
          slug="communications"
          title="Communications"
          sub="Providers, the templates they send, and sending itself"
          panels={{
            providers: <CommunicationsAdmin view="providers" />,
            email: <EmailStudio />,
            templates: <CommunicationsAdmin view="templates" />,
            send: <NotificationsAdmin />,
          }}
        />
      );
      break;

    case "money":
      body = (
        <MergedSection
          slug="money"
          title="Money"
          sub="Payment gateways, offline sales of levels and courses, and the affiliate programme. Revenue reporting is under Overview → Reports."
          panels={{ gateways: <MonetizationAdmin />, affiliate: <ReferralsAdmin />, payments: <PaymentsAdmin /> }}
        />
      );
      break;

    case "platform":
      body = (
        <MergedSection
          slug="platform"
          title="Platform & Settings"
          sub="Everything that configures the platform, and the systems it talks to"
          panels={{
            branding: <BrandingAdmin />,
            mobile: <MobileConfigSection />,
            analytics: <AnalyticsConnectionsAdmin />,
            flags: <PlanFeaturesAdmin view="flags" />,
            ai: <AiAdmin />,
            storage: <StorageSection />,
            database: <DatabaseSection />,
            api: <IntegrationsAdmin />,
            sync: <PartnerSyncAdmin />,
            automations: <AutomationsAdmin />,
          }}
        />
      );
      break;

    case "security":
      body = (
        <MergedSection
          slug="security"
          title="Security & Audit"
          sub="How people sign in, how staff sessions are held, and what staff did"
          panels={{ auth: <AuthPolicy />, devices: <DevicesStreamingAdmin />, audit: <Logs /> }}
        />
      );
      break;

    default:
      body = (
        <MergedSection
          slug=""
          title="Overview"
          sub="The platform at a glance, its analytics, and exports"
          panels={{ overview: <Overview />, analytics: <AnalyticsAdmin />, reports: <ReportsAdmin /> }}
        />
      );
  }
  return <SectionGuard slug={ADMIN_ITEMS.some((i) => i.slug === slug) ? slug : ""}>{body}</SectionGuard>;
}

/**
 * Learning & Events → Progression: XP rewards, and the Uniklife level matrix.
 *
 * The matrix was under Settings as `settings.view`; it keeps that gate here, so
 * opening Progression with `learning.view` alone shows XP rewards only.
 */
function Progression() {
  const { can } = useStaffAccess();
  return (
    <div className="space-y-6">
      <LmsXpSettings />
      {can("settings.view") ? <PlanFeaturesAdmin view="levels" /> : null}
    </div>
  );
}

/**
 * Security & Audit → Auth policy: member sign-in methods, then the staff-side
 * policy (platform_security_policy) and device approvals that used to be the
 * Staff page's inner "Security" tab.
 */
function AuthPolicy() {
  return (
    <div className="space-y-6">
      <SecurityAdmin />
      <div className="space-y-3">
        <SectionHead
          title="Staff sessions & devices"
          sub="2FA, passkeys, session timeout and IP rules for staff — and which staff devices are approved"
        />
        <StaffSessionsPanel />
      </div>
    </div>
  );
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
                downloadCsv(`uniklife-overview-${days}d-${new Date().toISOString().slice(0, 10)}.csv`,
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
          action={<a href="/admin/community?section=moderation" className="text-[11px] font-bold text-brand">Open</a>}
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
          action={<a href="/admin/security?section=audit" className="text-[11px] font-bold text-brand">All logs</a>}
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
          action={<a href="/admin/platform?section=api" className="text-[11px] font-bold text-brand">Integrations</a>}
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
          action={<a href="/admin/people?section=members" className="text-[11px] font-bold text-brand">All users</a>}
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
          action={<a href="/admin/platform?section=mobile" className="text-[11px] font-bold text-brand">Mobile</a>}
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
  const { can } = useStaffAccess();
  /* Rollback came from the Staff page's own "Audit logs" tab (EnrichedAuditPanel),
     which was a second copy of this log. Same permission gate it had there. */
  const canRollback = can("audit.configure") || can("security.write") || can("*");
  const [reloadKey, setReloadKey] = useState(0);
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
  }, [page, q, reloadKey]);

  async function onRollback(id: string) {
    const ok = await confirmDialog({
      title: "Mark this action rolled back?",
      description: "Records a rollback against the audit entry. It does not itself undo the change.",
      confirmLabel: "Roll back",
    });
    if (!ok) return;
    const res = await rollbackAudit(id, "Manual rollback from admin");
    if (!res.ok) toast(res.error || "Rollback failed", "danger");
    else {
      toast("Audit entry marked rolled back", "success");
      setReloadKey((k) => k + 1);
    }
  }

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
                downloadCsv(`uniklife-audit-p${page + 1}-${new Date().toISOString().slice(0, 10)}.csv`,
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
          <Table head={["Time", "Actor", "Action", "Subject", "Where", "Type", ""]}>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap px-4 py-2.5 text-ink-3" title={a.created_at}>
                  {ago(a.created_at)}
                </td>
                <td className="whitespace-nowrap px-4 py-2.5 font-semibold">{a.actor}</td>
                <td className="px-4 py-2.5">
                  {a.action}
                  {a.reason ? <span className="block text-[10px] text-ink-3">{a.reason}</span> : null}
                </td>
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
                <td className="px-4 py-2.5">
                  {canRollback && !a.rolled_back ? (
                    <button
                      type="button"
                      className={btn("ghost", "sm")}
                      title="Roll back"
                      aria-label="Roll back"
                      onClick={() => void onRollback(a.id)}
                    >
                      <Undo2 className="size-3.5" />
                    </button>
                  ) : null}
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

/* =============================== Database ================================= */

function DatabaseSection() {
  return (
    <div className="space-y-4">
      <SectionHead
        title="Database"
        sub="PostgreSQL-first architecture — built once to scale forever. Every table has RLS."
        actions={<button onClick={() => toast("Schema lives in the migrations folder + docs/DATABASE.md", "info")} className={btn("soft", "sm")}><Database className="size-3.5" /> Schema</button>}
      />
      <Tabs
        urlKey="tab"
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
