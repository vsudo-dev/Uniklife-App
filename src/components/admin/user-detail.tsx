"use client";

import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Ban,
  BadgeCheck,
  Bell,
  Building2,
  CalendarClock,
  ClipboardList,
  Clock,
  CreditCard,
  Download,
  ExternalLink,
  Fingerprint,
  FileText,
  Gauge,
  Heart,
  KeyRound,
  Loader2,
  LogIn,
  MessageSquare,
  MonitorSmartphone,
  Package,
  Pin,
  Rocket,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
  Wallet,
  XCircle,
  Zap,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Tabs } from "@/components/ui/tabs";
import {
  formatTokens,
  formatUsd,
  getUserAiUsage,
  listAiUsage,
  type AiUsageEvent,
  type AiUserUsage,
} from "@/lib/ai-services";
import { getPlan, PLAN_ORDER, type PlanId } from "@/lib/plans";
import {
  fetchAdminUserView,
  grantUserPlan,
  type AdminUserView,
} from "@/lib/admin-user";
import { toast } from "@/lib/store";
import { supabase } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, Table, type Tone } from "./widgets";
import { JourneyTag } from "@/components/profile/journey-rail";
import type { AdminUser, UserStatus } from "./data";

const INR = (n: number) => `₹${(n || 0).toLocaleString("en-IN")}`;
const fmtDate = (v?: string | null) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—");
const fmtDateTime = (v?: string | null) => (v ? new Date(v).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");

const USER_PILL: Record<UserStatus, Tone> = {
  active: "success",
  pending: "warning",
  suspended: "muted",
  banned: "danger",
};

const BIZ_STATUS_TONE: Record<string, Tone> = {
  draft: "warning",
  active: "success",
  suspended: "danger",
  deleted: "muted",
};

export function download(name: string, content: string, type = "text/plain") {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
      <span className="text-ink-3">{k}</span>
      <span className="text-right font-medium">{v}</span>
    </div>
  );
}

export type UserBiz = {
  id: string;
  slug: string;
  name: string;
  category: string;
  city: string;
  status: string;
  verified: boolean;
  gst: boolean;
  gstin?: string;
  role: string;
  planKey: string;
  trustScore: number;
  published: boolean;
  logoUrl?: string;
  phone?: string;
  email?: string;
};

export function UserDetail({
  user,
  onBack,
  onStatus,
  onDelete,
  onUserPatched,
}: {
  user: AdminUser;
  onBack: () => void;
  onStatus: (email: string, status: UserStatus, msg: string) => void | Promise<void>;
  /** Profile-only delete (never deletes businesses). */
  onDelete: (email: string, mode: "soft" | "hard", reason?: string) => void | Promise<void>;
  onUserPatched?: (patch: Partial<AdminUser>) => void;
}) {
  const [del, setDel] = useState(false);
  const [delMode, setDelMode] = useState<"soft" | "hard">("soft");
  const [delReason, setDelReason] = useState("");
  const [delBusy, setDelBusy] = useState(false);
  const [notes, setNotes] = useState<{ text: string; pinned: boolean }[]>([]);
  const [note, setNote] = useState("");
  const [businesses, setBusinesses] = useState<UserBiz[]>([]);
  const [bizLoading, setBizLoading] = useState(true);
  const [bizTick, setBizTick] = useState(0);

  // Full admin view (posts, products, RFQs, payments, devices, subscription,
  // security, activity) — service-role bundle via the admin-ops edge function.
  const [view, setView] = useState<AdminUserView | null>(null);
  const [viewLoading, setViewLoading] = useState(true);
  const [viewError, setViewError] = useState<string | null>(null);
  const [viewTick, setViewTick] = useState(0);
  const reloadView = () => setViewTick((t) => t + 1);

  useEffect(() => {
    let cancelled = false;
    setViewLoading(true);
    setViewError(null);
    if (!user.id) {
      setView(null);
      setViewLoading(false);
      setViewError("This member has no linked account id yet.");
      return;
    }
    void fetchAdminUserView(user.id).then(({ data, error }) => {
      if (cancelled) return;
      if (error) setViewError(error);
      setView(data ?? null);
      setViewLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [user.id, viewTick]);

  const plan = getPlan(view?.subscription?.planKey || PLAN_ORDER[0]);
  const risk = user.status === "banned" ? 90 : user.status === "suspended" ? 60 : 0;
  const riskTone: Tone = risk > 70 ? "danger" : risk > 40 ? "warning" : "success";
  const online = user.status === "active";
  const phone = user.phone || "—";
  const city = user.city || "—";

  useEffect(() => {
    let cancelled = false;
    async function loadBiz() {
      setBizLoading(true);
      if (!supabase || !user.id) {
        setBusinesses([]);
        setBizLoading(false);
        return;
      }
      const owned = await supabase
        .from("businesses")
        .select(
          "id, slug, name, category, city, status, verified, gst, gstin, plan_key, trust_score, published, logo_url, phone, email",
        )
        .eq("owner_id", user.id)
        .order("created_at", { ascending: true });

      const { data: mem } = await supabase
        .from("business_members")
        .select("business_id, role, status")
        .eq("user_id", user.id);

      const byId = new Map<string, UserBiz>();
      for (const r of owned.data ?? []) {
        const row = r as Record<string, unknown>;
        const id = String(row.id || "");
        if (!id) continue;
        byId.set(id, {
          id,
          slug: String(row.slug || id),
          name: String(row.name || "Business"),
          category: String(row.category || "—"),
          city: String(row.city || ""),
          status: String(row.status || "active"),
          verified: row.verified === true,
          gst: row.gst === true,
          gstin: row.gstin ? String(row.gstin) : undefined,
          role: "owner",
          planKey: String(row.plan_key || "free"),
          trustScore: typeof row.trust_score === "number" ? row.trust_score : 0,
          published: row.published !== false,
          logoUrl: row.logo_url ? String(row.logo_url) : undefined,
          phone: row.phone ? String(row.phone) : undefined,
          email: row.email ? String(row.email) : undefined,
        });
      }

      const extraIds = (mem ?? [])
        .map((m) => String((m as { business_id: string }).business_id))
        .filter((id) => id && !byId.has(id));
      if (extraIds.length) {
        const { data: team } = await supabase
          .from("businesses")
          .select(
            "id, slug, name, category, city, status, verified, gst, gstin, plan_key, trust_score, published, logo_url, phone, email",
          )
          .in("id", extraIds);
        const roleBy = new Map(
          (mem ?? []).map((m) => [
            String((m as { business_id: string }).business_id),
            String((m as { role: string }).role || "member"),
          ]),
        );
        for (const r of team ?? []) {
          const row = r as Record<string, unknown>;
          const id = String(row.id || "");
          if (!id) continue;
          byId.set(id, {
            id,
            slug: String(row.slug || id),
            name: String(row.name || "Business"),
            category: String(row.category || "—"),
            city: String(row.city || ""),
            status: String(row.status || "active"),
            verified: row.verified === true,
            gst: row.gst === true,
            gstin: row.gstin ? String(row.gstin) : undefined,
            role: roleBy.get(id) || "member",
            planKey: String(row.plan_key || "free"),
            trustScore: typeof row.trust_score === "number" ? row.trust_score : 0,
            published: row.published !== false,
            logoUrl: row.logo_url ? String(row.logo_url) : undefined,
            phone: row.phone ? String(row.phone) : undefined,
            email: row.email ? String(row.email) : undefined,
          });
        }
      }

      if (!cancelled) {
        setBusinesses([...byId.values()].sort((a, b) => a.name.localeCompare(b.name)));
        setBizLoading(false);
        onUserPatched?.({ businessCount: byId.size });
      }
    }
    void loadBiz();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reload on user + explicit tick only
  }, [user.id, bizTick]);

  function exportUser() {
    download(
      `user-${user.email || user.id || "export"}.json`,
      JSON.stringify(
        {
          ...user,
          plan: plan.name,
          risk,
          city,
          phone,
          businesses,
        },
        null,
        2,
      ),
      "application/json",
    );
    toast("User record exported (JSON)", "success");
  }

  const QUICK: { label: string; icon: LucideIcon; on: () => void; danger?: boolean }[] = [
    {
      label: "Verify",
      icon: UserCheck,
      on: () => toast(`${user.name} marked verified (profile flag is separate from businesses)`, "success"),
    },
    {
      label: user.status === "suspended" ? "Reactivate" : "Suspend",
      icon: Ban,
      on: () =>
        void onStatus(
          user.email,
          user.status === "suspended" ? "active" : "suspended",
          user.status === "suspended" ? `${user.name} reactivated` : `${user.name} suspended`,
        ),
    },
    {
      label: user.status === "banned" ? "Unban" : "Ban",
      icon: AlertTriangle,
      on: () =>
        void onStatus(
          user.email,
          user.status === "banned" ? "active" : "banned",
          user.status === "banned" ? `${user.name} unbanned` : `${user.name} banned`,
        ),
    },
    { label: "Login as", icon: LogIn, on: () => toast("Impersonation requires a secure staff session endpoint", "info") },
    { label: "Reset password", icon: KeyRound, on: () => toast("Password reset email — wire the auth admin API", "info") },
    { label: "Reset MFA", icon: ShieldCheck, on: () => toast("MFA reset — wire auth admin", "info") },
    { label: "Grant credits", icon: Sparkles, on: () => toast("Grant AI credits when wallet service is connected", "info") },
    { label: "Notify", icon: Bell, on: () => toast(`Notification queued for ${user.name}`, "info") },
    { label: "Export", icon: Download, on: exportUser },
    { label: "Report", icon: FileText, on: () => toast("User report generated", "success") },
  ];

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 transition hover:text-ink"
      >
        <ArrowLeft className="size-4" /> All users
      </button>

      <div className="card p-4">
        <div className="flex flex-wrap items-start gap-3">
          <Avatar name={user.name} src={user.avatarUrl} size={56} />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-base font-extrabold">
              {user.name}
              <Pill tone={USER_PILL[user.status]}>{user.status}</Pill>
              {user.verified && (
                <Pill tone="success">
                  <BadgeCheck className="size-3" /> verified
                </Pill>
              )}
              {online && (
                <Pill tone="success">
                  <span className="size-1.5 rounded-full bg-success" /> active
                </Pill>
              )}
            </p>
            <p className="text-[12px] text-ink-3">
              {user.email || "—"}
              {phone !== "—" ? ` · ${phone}` : ""}
              {user.handle ? ` · @${user.handle}` : ""}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <span className="pill bg-gold/10 font-semibold text-gold">{plan.name} plan</span>
              {user.uniklifeJourney ? (
                <span className="pill inline-flex items-center gap-1 bg-card-2 font-semibold text-ink-2">
                  Uniklife <JourneyTag journey={user.uniklifeJourney} />
                </span>
              ) : null}
              <Pill tone="brand">Trust {user.trust}</Pill>
              <Pill tone={riskTone}>
                <Gauge className="size-3" /> Risk {risk}
              </Pill>
              <Pill tone="muted">{user.role}</Pill>
              <Pill tone="muted">
                <Building2 className="size-3" /> {businesses.length || user.businessCount || 0} businesses
              </Pill>
              {city !== "—" && <Pill tone="muted">{city}</Pill>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDelMode("soft");
              setDelReason("");
              setDel(true);
            }}
            className={btn("soft", "sm")}
          >
            <Trash2 className="size-3.5 text-danger" /> Delete profile
          </button>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-line pt-3">
          {QUICK.map((a) => {
            const Icon = a.icon;
            return (
              <button key={a.label} type="button" onClick={a.on} className={btn("soft", "sm")}>
                <Icon className="size-3.5" /> {a.label}
              </button>
            );
          })}
        </div>
      </div>

      <Tabs
        items={[
          {
            id: "overview",
            label: "Overview",
            content: (
              <Overview
                user={user}
                view={view}
                risk={risk}
                riskTone={riskTone}
                businessCount={businesses.length || user.businessCount || 0}
              />
            ),
          },
          {
            id: "profile",
            label: "Profile",
            content: <ProfileTab user={user} phone={phone} city={city} />,
          },
          {
            id: "posts",
            label: view ? `Posts (${view.counts.posts})` : "Posts",
            content: <PostsTab view={view} loading={viewLoading} error={viewError} />,
          },
          {
            id: "products",
            label: view ? `Products (${view.counts.products})` : "Products",
            content: <ProductsTab view={view} loading={viewLoading} error={viewError} />,
          },
          {
            id: "requirements",
            label: view ? `Requirements (${view.counts.rfqs})` : "Requirements",
            content: <RequirementsTab view={view} loading={viewLoading} error={viewError} />,
          },
          {
            id: "subscription",
            label: "Plan & billing",
            content: (
              <PlanTab
                user={user}
                view={view}
                loading={viewLoading}
                error={viewError}
                onChanged={reloadView}
              />
            ),
          },
          {
            id: "payments",
            label: view ? `Payments (${view.counts.payments})` : "Payments",
            content: <PaymentsTab view={view} loading={viewLoading} error={viewError} />,
          },
          {
            id: "security",
            label: "Security",
            content: <SecurityTab view={view} loading={viewLoading} risk={risk} riskTone={riskTone} />,
          },
          {
            id: "devices",
            label: view ? `Devices (${view.counts.devices})` : "Devices",
            content: <DevicesTab view={view} loading={viewLoading} error={viewError} />,
          },
          {
            id: "activity",
            label: "Activity",
            content: <ActivityTab view={view} loading={viewLoading} joined={user.joined} />,
          },
          { id: "ai", label: "AI usage", content: <AiUsageTab user={user} /> },
          {
            id: "business",
            label: `Businesses (${businesses.length || user.businessCount || 0})`,
            content: <BusinessTab user={user} businesses={businesses} loading={bizLoading} />,
          },
          {
            id: "notes",
            label: "Notes",
            content: <NotesTab notes={notes} setNotes={setNotes} note={note} setNote={setNote} />,
          },
        ]}
      />

      <Modal
        open={del}
        onClose={() => !delBusy && setDel(false)}
        title={`Delete user profile — ${user.name}?`}
        sub="User profile only. Business profiles are never deleted here — use Admin → Businesses."
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              disabled={delBusy}
              onClick={() => setDel(false)}
              className={btn("soft", "md", "flex-1")}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={delBusy || !delReason.trim()}
              onClick={async () => {
                setDelBusy(true);
                await onDelete(user.email, delMode, delReason.trim());
                setDelBusy(false);
                setDel(false);
              }}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-danger px-4.5 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
            >
              {delBusy ? <Loader2 className="size-4 animate-spin" /> : null}
              {delMode === "hard" ? "Delete profile forever" : "Ban profile"}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setDelMode("soft")}
              className={cn(
                "rounded-full px-3 py-1.5 text-[12px] font-semibold",
                delMode === "soft" ? "bg-brand text-white" : "bg-card-2 text-ink-2",
              )}
            >
              Soft (ban profile)
            </button>
            <button
              type="button"
              onClick={() => setDelMode("hard")}
              className={cn(
                "rounded-full px-3 py-1.5 text-[12px] font-semibold",
                delMode === "hard" ? "bg-danger text-white" : "bg-card-2 text-ink-2",
              )}
            >
              Hard (remove auth + profile)
            </button>
          </div>
          <input
            value={delReason}
            onChange={(e) => setDelReason(e.target.value)}
            placeholder="Reason (required)…"
            className="input w-full"
          />
          <p className="text-[11px] text-ink-3">
            {delMode === "soft"
              ? "Sets account_status to banned. User cannot use the app as active. All businesses stay intact."
              : "Removes the auth user + profile row. Business listings remain with the owner cleared. Manage businesses separately."}
          </p>
        </div>
      </Modal>
    </div>
  );
}

/* --------------------------------- tabs ----------------------------------- */

/* Shared async-state wrapper for the data tabs. */
function TabState({
  loading,
  error,
  empty,
  emptyText,
  children,
}: {
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  emptyText?: string;
  children: React.ReactNode;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading…
      </div>
    );
  }
  if (error) {
    return (
      <div className="card border border-warning/30 bg-warning/5 p-4 text-[13px]">
        <p className="font-bold text-warning">Could not load</p>
        <p className="mt-1 text-ink-2">{error}</p>
      </div>
    );
  }
  if (empty) {
    return <div className="card p-6 text-center text-[13px] text-ink-3">{emptyText || "Nothing here yet."}</div>;
  }
  return <>{children}</>;
}

function planLabel(key?: string | null) {
  if (!key) return "Free";
  const p = getPlan(key);
  return p.name || key;
}

function Overview({
  user,
  view,
  risk,
  riskTone,
  businessCount,
}: {
  user: AdminUser;
  view: AdminUserView | null;
  risk: number;
  riskTone: Tone;
  businessCount: number;
}) {
  const sub = view?.subscription;
  const planName = planLabel(sub?.planKey);
  const c = view?.counts;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Plan" value={planName} icon={Wallet} tone={sub && sub.planKey !== "free" ? "warning" : "muted"} />
        <Kpi label="Posts" value={c ? String(c.posts) : "—"} icon={MessageSquare} tone="brand" />
        <Kpi label="Products" value={c ? String(c.products) : "—"} icon={Package} tone="info" />
        <Kpi label="Requirements" value={c ? String(c.rfqs) : "—"} icon={ClipboardList} tone="ai" />
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Businesses" value={String(businessCount)} icon={Building2} tone="brand" />
        <Kpi label="Trust score" value={`${user.trust}`} icon={ShieldCheck} tone="success" />
        <Kpi label="Risk" value={`${risk}`} icon={Gauge} tone={riskTone} />
        <Kpi label="Devices" value={c ? String(c.devices) : "—"} icon={MonitorSmartphone} tone="info" />
      </div>
      <Panel title="User summary" sub="Live profile">
        <p className="text-[13px] leading-relaxed text-ink-2">
          {user.name} · {user.role} · {user.status}
          {user.company ? ` · ${user.company}` : ""}
          {user.city ? ` · ${user.city}` : ""}. Joined {user.joined}.
          {businessCount > 0
            ? ` Owns or belongs to ${businessCount} business${businessCount === 1 ? "" : "es"}.`
            : " No businesses linked yet."}
          {sub && sub.planKey !== "free"
            ? ` On ${planName}${sub.currentPeriodEnd ? ` until ${fmtDate(sub.currentPeriodEnd)}` : ""}.`
            : ""}
        </p>
      </Panel>
    </div>
  );
}

function ProfileTab({ user, phone, city }: { user: AdminUser; phone: string; city: string }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Personal">
        <Row k="Name" v={user.name} />
        <Row k="Email" v={user.email || "—"} />
        <Row k="Phone" v={phone} />
        <Row k="Location" v={city} />
        <Row k="Company" v={user.company || "—"} />
        <Row k="Handle" v={user.handle ? `@${user.handle}` : "—"} />
        <Row k="Website" v={user.website || "—"} />
      </Panel>
      <Panel title="Account">
        <Row k="Registered" v={user.joined} />
        <Row k="Role" v={user.role} />
        <Row k="Status" v={<Pill tone={USER_PILL[user.status]}>{user.status}</Pill>} />
        <Row k="Verified" v={user.verified ? "Yes" : "No"} />
        <Row k="Trust" v={String(user.trust)} />
        <Row k="User ID" v={user.id ? <span className="font-mono text-[11px]">{user.id}</span> : "—"} />
      </Panel>
      {user.bio ? (
        <Panel title="Bio" className="lg:col-span-2">
          <p className="text-[13px] text-ink-2">{user.bio}</p>
        </Panel>
      ) : null}
    </div>
  );
}

function AiUsageTab({ user }: { user: AdminUser }) {
  const [summary, setSummary] = useState<AiUserUsage | null>(null);
  const [events, setEvents] = useState<AiUsageEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      if (!user.id) {
        try {
          const { supabase: sb } = await import("@/lib/supabase/client");
          if (!sb) {
            if (active) {
              setLoading(false);
              setError("Service unavailable");
            }
            return;
          }
          const { data } = await sb.from("profiles").select("id").eq("email", user.email).maybeSingle();
          const uid = data?.id as string | undefined;
          if (!uid) {
            if (active) {
              setSummary({
                user_id: null,
                requests: 0,
                ok_requests: 0,
                error_requests: 0,
                prompt_tokens: 0,
                completion_tokens: 0,
                total_tokens: 0,
                cost_usd: 0,
                last_used_at: null,
              });
              setEvents([]);
              setLoading(false);
            }
            return;
          }
          const [u, e] = await Promise.all([getUserAiUsage(uid), listAiUsage({ userId: uid, limit: 40 })]);
          if (!active) return;
          if (u.error) setError(u.error);
          setSummary(u.data);
          setEvents(e.data);
          setLoading(false);
          return;
        } catch (err) {
          if (active) {
            setError((err as Error).message);
            setLoading(false);
          }
          return;
        }
      }
      const [u, e] = await Promise.all([
        getUserAiUsage(user.id),
        listAiUsage({ userId: user.id, limit: 40 }),
      ]);
      if (!active) return;
      if (u.error) setError(u.error);
      setSummary(u.data);
      setEvents(e.data);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [user.email, user.id]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading AI usage…
      </div>
    );
  }

  if (error) {
    return (
      <div className="card border border-warning/30 bg-warning/5 p-4 text-[13px]">
        <p className="font-bold text-warning">Could not load AI usage</p>
        <p className="mt-1 text-ink-2">{error}</p>
      </div>
    );
  }

  const s = summary ?? {
    requests: 0,
    ok_requests: 0,
    error_requests: 0,
    prompt_tokens: 0,
    completion_tokens: 0,
    total_tokens: 0,
    cost_usd: 0,
    last_used_at: null,
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Requests" value={String(s.requests)} icon={Sparkles} tone="ai" />
        <Kpi label="Tokens" value={formatTokens(s.total_tokens)} icon={Zap} tone="brand" />
        <Kpi label="Est. cost" value={formatUsd(s.cost_usd)} icon={Wallet} tone="warning" />
        <Kpi
          label="Errors"
          value={String(s.error_requests)}
          icon={AlertTriangle}
          tone={s.error_requests ? "danger" : "success"}
        />
      </div>

      <Panel title="Usage summary" sub="Platform default AI from Admin → AI">
        <Row k="Prompt tokens" v={formatTokens(s.prompt_tokens)} />
        <Row k="Completion tokens" v={formatTokens(s.completion_tokens)} />
        <Row k="Successful" v={String(s.ok_requests)} />
        <Row k="Last used" v={s.last_used_at ? new Date(s.last_used_at).toLocaleString() : "Never"} />
      </Panel>

      <Panel title="Recent AI calls" sub="From ai_usage_events">
        {events.length === 0 ? (
          <p className="py-4 text-center text-[13px] text-ink-3">No AI usage recorded for this user yet.</p>
        ) : (
          <Table head={["When", "Provider", "Model", "Tokens", "Status"]}>
            {events.map((e) => (
              <tr key={e.id}>
                <td className="px-4 py-2.5 text-[12px] text-ink-3 whitespace-nowrap">
                  {e.created_at ? new Date(e.created_at).toLocaleString() : "—"}
                </td>
                <td className="px-4 py-2.5 text-[12px] font-semibold">{e.provider_key || "—"}</td>
                <td className="px-4 py-2.5 font-mono text-[11px]">{e.model || "—"}</td>
                <td className="px-4 py-2.5 tabular-nums text-[12px]">{formatTokens(e.total_tokens)}</td>
                <td className="px-4 py-2.5">
                  <Pill tone={e.status === "ok" ? "success" : "danger"}>{e.status}</Pill>
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}

const PLAN_TONE: Record<string, Tone> = { free: "muted", pro: "brand", max: "ai" };
const SUB_STATUS_TONE: Record<string, Tone> = {
  active: "success",
  comp: "ai",
  trialing: "info",
  past_due: "warning",
  canceled: "muted",
};

function PlanTab({
  user,
  view,
  loading,
  error,
  onChanged,
}: {
  user: AdminUser;
  view: AdminUserView | null;
  loading: boolean;
  error: string | null;
  onChanged: () => void;
}) {
  const sub = view?.subscription;
  const comp = view?.comp;
  const plan = getPlan(sub?.planKey || "free");

  // Grant form — default to Pro / 1 year.
  const grantable = PLAN_ORDER.filter((p) => p !== "free") as PlanId[];
  const [planKey, setPlanKey] = useState<PlanId>((grantable[0] as PlanId) || "pro");
  const [unit, setUnit] = useState<"years" | "months">("years");
  const [amount, setAmount] = useState(1);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<"grant" | "free" | null>(null);

  const months = Math.max(1, unit === "years" ? amount * 12 : amount);
  const preview = (() => {
    const d = new Date();
    d.setMonth(d.getMonth() + months);
    return d;
  })();

  async function grant(targetPlan: PlanId, reset?: boolean) {
    if (!user.id) {
      toast("This member has no linked account id.", "danger");
      return;
    }
    setBusy(reset ? "free" : "grant");
    const { data, error: err } = await grantUserPlan({
      userId: user.id,
      planKey: targetPlan,
      cycle: unit === "years" ? "yearly" : "monthly",
      months,
      reason: reason.trim() || undefined,
    });
    setBusy(null);
    if (err) {
      toast(err, "danger");
      return;
    }
    if (targetPlan === "free") {
      toast(`${user.name} moved to Free — grant revoked`, "success");
    } else {
      toast(
        `${getPlan(targetPlan).name} granted to ${user.name} until ${fmtDate(data?.currentPeriodEnd)}`,
        "success",
      );
    }
    setReason("");
    onChanged();
  }

  return (
    <TabState loading={loading} error={error}>
      <div className="space-y-4">
        {/* Current subscription */}
        <Panel
          title="Current subscription"
          action={
            <div className="flex items-center gap-1.5">
              <Pill tone={PLAN_TONE[sub?.planKey || "free"] || "muted"}>{plan.name}</Pill>
              {sub?.status ? <Pill tone={SUB_STATUS_TONE[sub.status] || "muted"}>{sub.status}</Pill> : null}
            </div>
          }
        >
          <Row k="Plan" v={plan.name} />
          <Row k="Billing cycle" v={sub?.cycle ? sub.cycle : "—"} />
          <Row k="Source" v={sub?.source || "—"} />
          <Row
            k="Access until"
            v={
              sub?.currentPeriodEnd ? (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="size-3.5 text-ink-3" /> {fmtDate(sub.currentPeriodEnd)}
                </span>
              ) : (
                "No expiry"
              )
            }
          />
          <Row k="AI credits" v={plan.aiCredits || "—"} />
          <Row k="Storage" v={plan.storage || "—"} />
          {comp?.active ? (
            <Row
              k="Complimentary grant"
              v={
                <span className="text-right">
                  {comp.reason || "Granted by admin"}
                  {comp.expiresAt ? ` · until ${fmtDate(comp.expiresAt)}` : ""}
                </span>
              }
            />
          ) : null}
        </Panel>

        {/* Direct plan grant */}
        <Panel
          title="Grant a plan"
          sub="Direct upgrade for this member — real subscription, no payment. Audit-logged."
        >
          <div className="space-y-3.5">
            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-ink-3">Plan</p>
              <div className="flex flex-wrap gap-1.5">
                {grantable.map((p) => {
                  const info = getPlan(p);
                  const on = planKey === p;
                  return (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPlanKey(p)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition",
                        on ? "border-brand bg-brand text-white" : "border-line bg-card-2 text-ink-2 hover:text-ink",
                      )}
                    >
                      {p === "max" ? <Rocket className="size-3.5" /> : <Sparkles className="size-3.5" />}
                      {info.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="mb-1.5 block text-[11px] font-semibold text-ink-3">Duration</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={unit === "years" ? 10 : 120}
                    value={amount}
                    onChange={(e) => setAmount(Math.max(1, Math.min(unit === "years" ? 10 : 120, Number(e.target.value) || 1)))}
                    className="input h-9 w-20"
                  />
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as "years" | "months")}
                    className="input h-9 w-28"
                  >
                    <option value="years">Years</option>
                    <option value="months">Months</option>
                  </select>
                </div>
              </label>
              <div className="rounded-xl border border-line bg-card-2/60 px-3 py-2">
                <p className="text-[10px] font-semibold text-ink-3">Access until</p>
                <p className="flex items-center gap-1.5 text-[13px] font-bold">
                  <CalendarClock className="size-3.5 text-brand" />
                  {preview.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}
                </p>
              </div>
            </div>

            <input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason (optional — e.g. partner, support goodwill)…"
              className="input h-9 w-full"
            />

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy !== null || !user.id}
                onClick={() => void grant(planKey)}
                className={btn("primary", "sm", "disabled:opacity-50")}
              >
                {busy === "grant" ? <Loader2 className="size-3.5 animate-spin" /> : <Rocket className="size-3.5" />}
                Grant {getPlan(planKey).name} · {unit === "years" ? `${amount}y` : `${amount}m`}
              </button>
              {sub && sub.planKey !== "free" ? (
                <button
                  type="button"
                  disabled={busy !== null || !user.id}
                  onClick={() => void grant("free" as PlanId, true)}
                  className={btn("soft", "sm", "disabled:opacity-50")}
                >
                  {busy === "free" ? <Loader2 className="size-3.5 animate-spin" /> : <XCircle className="size-3.5" />}
                  Revoke to Free
                </button>
              ) : null}
            </div>
            {!user.id ? (
              <p className="text-[11px] text-warning">This member has no linked account id — cannot grant a plan.</p>
            ) : null}
          </div>
        </Panel>
      </div>
    </TabState>
  );
}

function PostsTab({ view, loading, error }: { view: AdminUserView | null; loading: boolean; error: string | null }) {
  const posts = view?.posts ?? [];
  return (
    <TabState loading={loading} error={error} empty={!loading && posts.length === 0} emptyText="This user hasn't posted yet.">
      <Panel title={`${view?.counts.posts ?? posts.length} posts`} sub="Newest 50 · live from posts">
        <div className="space-y-2">
          {posts.map((p) => (
            <div key={p.id} className="rounded-xl border border-line bg-card-2/50 p-3">
              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                <Pill tone="muted" className="capitalize">{p.kind || "update"}</Pill>
                {p.visibility && p.visibility !== "public" ? <Pill tone="warning">{p.visibility}</Pill> : null}
                <span className="text-[11px] text-ink-3">{fmtDateTime(p.created_at)}</span>
                {p.edited_at ? <span className="text-[11px] text-ink-3">· edited</span> : null}
              </div>
              {p.text ? <p className="line-clamp-3 text-[13px] text-ink-2">{p.text}</p> : <p className="text-[12px] italic text-ink-3">Media / no text</p>}
              <div className="mt-1.5 flex gap-3 text-[11px] text-ink-3">
                <span className="inline-flex items-center gap-1"><Heart className="size-3" /> {p.like_count ?? 0}</span>
                <span className="inline-flex items-center gap-1"><MessageSquare className="size-3" /> {p.comment_count ?? 0}</span>
                <span className="inline-flex items-center gap-1"><TrendingUp className="size-3" /> {p.share_count ?? 0}</span>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </TabState>
  );
}

function ProductsTab({ view, loading, error }: { view: AdminUserView | null; loading: boolean; error: string | null }) {
  const products = view?.products ?? [];
  return (
    <TabState loading={loading} error={error} empty={!loading && products.length === 0} emptyText="No catalogue listings for this user's businesses.">
      <Panel title={`${view?.counts.products ?? products.length} products`} sub="Across all businesses this user owns">
        <Table head={["Product", "Business", "Price", "City", "Status", "Listed"]}>
          {products.map((p) => (
            <tr key={p.id}>
              <td className="px-4 py-2.5 text-[13px] font-semibold">{p.title}</td>
              <td className="px-4 py-2.5 text-[12px] text-ink-3">{p.business_name || "—"}</td>
              <td className="px-4 py-2.5 text-[12px] tabular-nums">{p.price != null ? INR(p.price) : "—"}</td>
              <td className="px-4 py-2.5 text-[12px] text-ink-3">{p.city || "—"}</td>
              <td className="px-4 py-2.5"><Pill tone={p.active === false ? "muted" : "success"}>{p.active === false ? "hidden" : "active"}</Pill></td>
              <td className="px-4 py-2.5 text-[12px] whitespace-nowrap text-ink-3">{fmtDate(p.created_at)}</td>
            </tr>
          ))}
        </Table>
      </Panel>
    </TabState>
  );
}

const RFQ_TONE: Record<string, Tone> = {
  open: "success",
  in_progress: "info",
  awarded: "brand",
  completed: "muted",
  closed: "muted",
  cancelled: "danger",
};

function RequirementsTab({ view, loading, error }: { view: AdminUserView | null; loading: boolean; error: string | null }) {
  const rfqs = view?.rfqs ?? [];
  return (
    <TabState loading={loading} error={error} empty={!loading && rfqs.length === 0} emptyText="This user hasn't posted any requirements (RFQs).">
      <Panel title={`${view?.counts.rfqs ?? rfqs.length} requirements`} sub="Buyer RFQs · live from rfqs">
        <div className="space-y-2">
          {rfqs.map((r) => (
            <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card-2/50 p-3">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-bold">
                  {r.title}
                  <Pill tone={RFQ_TONE[r.status] || "muted"} className="capitalize">{(r.status || "").replace(/_/g, " ")}</Pill>
                </p>
                <p className="text-[11px] text-ink-3">
                  {[r.category, r.city, r.budget, `${r.quote_count ?? 0} quotes`].filter(Boolean).join(" · ")}
                </p>
              </div>
              <span className="text-[11px] whitespace-nowrap text-ink-3">{fmtDate(r.created_at)}</span>
            </div>
          ))}
        </div>
      </Panel>
    </TabState>
  );
}

/** Read-only related businesses — delete/suspend only from Admin → Businesses. */
function BusinessTab({
  user,
  businesses,
  loading,
}: {
  user: AdminUser;
  businesses: UserBiz[];
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 py-12 text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading businesses…
      </div>
    );
  }

  if (businesses.length === 0) {
    return (
      <Panel title="Linked businesses" action={<Pill tone="muted">None</Pill>}>
        <p className="py-4 text-center text-[13px] text-ink-3">
          {user.name} has no owned or team businesses. User management does not create or delete businesses.
        </p>
      </Panel>
    );
  }

  return (
    <div className="space-y-3">
      <Panel
        title={`${businesses.length} linked business${businesses.length === 1 ? "" : "es"}`}
        sub="Read-only here · delete or suspend businesses from Admin → Businesses only"
        action={
          <Link href="/admin/businesses" className={btn("soft", "sm")}>
            <Building2 className="size-3.5" /> Businesses admin
          </Link>
        }
      >
        <div className="space-y-2">
          {businesses.map((b) => (
            <div
              key={b.id}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card-2/60 p-3"
            >
              <Avatar name={b.name} src={b.logoUrl} size={40} shape="squircle" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-[13px] font-bold">
                  {b.name}
                  {b.verified && <BadgeCheck className="size-3.5 text-success" />}
                  <Pill tone={BIZ_STATUS_TONE[b.status] || "muted"}>{b.status}</Pill>
                  <Pill tone="muted" className="capitalize">
                    {b.role.replace(/_/g, " ")}
                  </Pill>
                </p>
                <p className="text-[11px] text-ink-3">
                  {[b.category, b.city, b.gst || b.gstin ? "GST" : null, `plan ${b.planKey}`, `trust ${b.trustScore}`]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {b.gstin ? <p className="font-mono text-[10px] text-ink-3">{b.gstin}</p> : null}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Link href={`/business/${encodeURIComponent(b.slug)}`} target="_blank" className={btn("soft", "sm")}>
                  <ExternalLink className="size-3.5" /> Open
                </Link>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

function SecurityTab({
  view,
  loading,
  risk,
  riskTone,
}: {
  view: AdminUserView | null;
  loading: boolean;
  risk: number;
  riskTone: Tone;
}) {
  const sec = view?.security;
  const sessions = view?.counts.devices ?? 0;
  return (
    <TabState loading={loading}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi label="Risk score" value={`${risk}`} icon={Gauge} tone={riskTone} />
          <Kpi label="Active sessions" value={String(sessions)} icon={MonitorSmartphone} tone="info" />
          <Kpi
            label="2FA"
            value={sec?.twofaEnabled ? "On" : "Off"}
            icon={ShieldCheck}
            tone={sec?.twofaEnabled ? "success" : "muted"}
          />
          <Kpi
            label="Passkeys"
            value={sec ? String(sec.passkeyCount) : "—"}
            icon={Fingerprint}
            tone={sec && sec.passkeyCount > 0 ? "success" : "muted"}
          />
        </div>
        <Panel title="Verification & auth">
          <Row k="Account risk" v={risk === 0 ? "Low" : risk > 70 ? "High" : "Medium"} />
          <Row
            k="Email confirmed"
            v={sec?.emailConfirmed ? <Pill tone="success">Yes</Pill> : <Pill tone="warning">No</Pill>}
          />
          <Row k="Phone" v={sec?.phone || "—"} />
          <Row
            k="Two-factor (TOTP)"
            v={sec?.twofaEnabled ? <Pill tone="success">Enabled</Pill> : <Pill tone="muted">Disabled</Pill>}
          />
          <Row
            k="Passkeys"
            v={sec ? `${sec.passkeyCount} registered${sec.passkeyEnabled ? " · enabled" : ""}` : "—"}
          />
          <Row k="Last sign-in" v={fmtDateTime(sec?.lastSignInAt)} />
        </Panel>
      </div>
    </TabState>
  );
}

function DevicesTab({ view, loading, error }: { view: AdminUserView | null; loading: boolean; error: string | null }) {
  const devices = view?.devices ?? [];
  return (
    <TabState
      loading={loading}
      error={error}
      empty={!loading && devices.length === 0}
      emptyText="No registered devices. Devices appear here after the user signs in on the app."
    >
      <Panel title={`${devices.length} device${devices.length === 1 ? "" : "s"}`} sub="Registered sessions · live from user_devices">
        <div className="space-y-2">
          {devices.map((d, i) => (
            <div key={d.session_id || i} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card-2/50 p-3">
              <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
                <MonitorSmartphone className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-bold">
                  {d.device_name || d.client || "Device"}
                  {d.platform ? <span className="ml-1.5 text-[11px] font-medium text-ink-3">· {d.platform}</span> : null}
                </p>
                <p className="text-[11px] text-ink-3">
                  {[
                    d.os_name ? `${d.os_name}${d.os_version ? ` ${d.os_version}` : ""}` : null,
                    d.client,
                    d.app_version ? `v${d.app_version}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </p>
              </div>
              <div className="text-right">
                <p className="text-[10px] font-semibold text-ink-3">Last seen</p>
                <p className="text-[12px] font-medium">{fmtDateTime(d.last_seen)}</p>
              </div>
            </div>
          ))}
        </div>
      </Panel>
    </TabState>
  );
}

const PAY_STATUS_TONE: Record<string, Tone> = {
  success: "success",
  comp: "ai",
  pending: "warning",
  failed: "danger",
  refunded: "muted",
  disputed: "danger",
};

function PaymentsTab({ view, loading, error }: { view: AdminUserView | null; loading: boolean; error: string | null }) {
  const payments = view?.payments ?? [];
  const total = payments.filter((p) => p.status === "success").reduce((sum, p) => sum + (p.amount_inr || 0), 0);
  return (
    <TabState
      loading={loading}
      error={error}
      empty={!loading && payments.length === 0}
      emptyText="No payments recorded for this user yet."
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <Kpi label="Payments" value={String(payments.length)} icon={CreditCard} tone="brand" />
          <Kpi label="Lifetime paid" value={INR(total)} icon={Wallet} tone="success" />
          <Kpi
            label="Last payment"
            value={payments[0] ? fmtDate(payments[0].created_at) : "—"}
            icon={Clock}
            tone="info"
          />
        </div>
        <Panel title="Payment history" sub="Live from payments">
          <Table head={["Date", "Plan", "Cycle", "Amount", "Method", "Status"]}>
            {payments.map((p) => (
              <tr key={p.id}>
                <td className="px-4 py-2.5 text-[12px] whitespace-nowrap text-ink-3">{fmtDate(p.created_at)}</td>
                <td className="px-4 py-2.5 text-[12px] font-semibold capitalize">{p.plan_key}</td>
                <td className="px-4 py-2.5 text-[12px] text-ink-3">{p.cycle}</td>
                <td className="px-4 py-2.5 text-[12px] tabular-nums font-semibold">
                  {INR(p.amount_inr)}
                  {p.discount_inr ? <span className="ml-1 text-[10px] text-success">-{INR(p.discount_inr)}</span> : null}
                </td>
                <td className="px-4 py-2.5 text-[12px] text-ink-3">{p.method || p.gateway_vendor || "—"}</td>
                <td className="px-4 py-2.5"><Pill tone={PAY_STATUS_TONE[p.status] || "muted"}>{p.status}</Pill></td>
              </tr>
            ))}
          </Table>
        </Panel>
      </div>
    </TabState>
  );
}

function ActivityTab({
  view,
  loading,
  joined,
}: {
  view: AdminUserView | null;
  loading: boolean;
  joined: string;
}) {
  const events = view?.activity ?? [];
  return (
    <TabState loading={loading}>
      <Panel title="Activity timeline" sub="Audit events where this user is the subject or actor">
        <div className="space-y-0">
          {events.map((e, i) => (
            <div key={e.id || i} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span className="mt-1 size-2.5 shrink-0 rounded-full bg-brand" />
                {i < events.length - 1 ? <span className="w-px flex-1 bg-line" /> : null}
              </div>
              <div className="pb-3.5">
                <p className="text-[13px] font-semibold">{e.action}</p>
                <p className="text-[11px] text-ink-3">
                  {fmtDateTime(e.created_at)}
                  {e.subject_type ? ` · ${e.subject_type}` : ""}
                  {e.reason ? ` · ${e.reason}` : ""}
                </p>
              </div>
            </div>
          ))}
          <div className="flex gap-3">
            <div className="flex flex-col items-center">
              <span className="mt-1 size-2.5 shrink-0 rounded-full bg-success" />
            </div>
            <div className="pb-1">
              <p className="text-[13px] font-semibold">Account on record</p>
              <p className="text-[11px] text-ink-3">{joined || "—"}</p>
            </div>
          </div>
        </div>
      </Panel>
    </TabState>
  );
}

function NotesTab({
  notes,
  setNotes,
  note,
  setNote,
}: {
  notes: { text: string; pinned: boolean }[];
  setNotes: (fn: (n: { text: string; pinned: boolean }[]) => { text: string; pinned: boolean }[]) => void;
  note: string;
  setNote: (v: string) => void;
}) {
  function add() {
    if (!note.trim()) return;
    setNotes((n) => [{ text: note.trim(), pinned: false }, ...n]);
    setNote("");
    toast("Note added", "success");
  }
  return (
    <div className="space-y-3">
      <Panel title="Internal admin notes" sub="Private — never visible to the user">
        <div className="flex gap-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && add()}
            placeholder="Add a private note…"
            className="input flex-1"
          />
          <button type="button" onClick={add} disabled={!note.trim()} className={btn("primary", "sm", "disabled:opacity-40")}>
            Add
          </button>
        </div>
      </Panel>
      <div className="space-y-2">
        {notes.map((n, i) => (
          <div key={i} className={cn("card flex items-start gap-2.5 p-3.5", n.pinned && "border-gold/30 bg-gold/5")}>
            {n.pinned && <Pin className="mt-0.5 size-3.5 shrink-0 text-gold" />}
            <p className="flex-1 text-[13px] text-ink-2">{n.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
