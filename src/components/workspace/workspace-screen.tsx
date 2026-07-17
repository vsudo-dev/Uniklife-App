"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  BarChart3,
  Building2,
  CalendarDays,
  CreditCard,
  Eye,
  Gem,
  Gift,
  GraduationCap,
  Handshake,
  Languages,
  LifeBuoy,
  Loader2,
  LogOut,
  Package,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingUp,
  User,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TrustScore, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { listMyBusinesses, type MyBusiness } from "@/lib/business-profiles";
import { getPlan } from "@/lib/plans";
import {
  fetchUserAnalytics,
  subscribeUserAnalytics,
  type UserAnalyticsSnapshot,
} from "@/lib/user-analytics";
import { toast, useStore } from "@/lib/store";
import { signOutUser } from "@/lib/supabase/auth";
import { cn } from "@/lib/utils";

type Item = {
  icon: LucideIcon;
  label: string;
  href?: string;
  onClick?: () => void;
  cls: string;
};

const BUSINESS: Item[] = [
  { icon: User, label: "My Profile", href: "/profile", cls: "bg-brand/10 text-brand" },
  { icon: Store, label: "Marketplace", href: "/marketplace", cls: "bg-market/10 text-market" },
  { icon: Building2, label: "Directory", href: "/directory", cls: "bg-brand/10 text-brand" },
  { icon: BarChart3, label: "Analytics", href: "/analytics", cls: "bg-analytics/10 text-analytics" },
  { icon: Building2, label: "Businesses", href: "/businesses", cls: "bg-gold/10 text-gold" },
];

const GROW: Item[] = [
  { icon: Gem, label: "For You", href: "/directory?view=foryou", cls: "bg-gold/10 text-gold" },
  { icon: Users, label: "Communities", href: "/communities", cls: "bg-community/10 text-community" },
  { icon: CalendarDays, label: "Events", href: "/events", cls: "bg-events/10 text-events" },
  { icon: GraduationCap, label: "Learning", href: "/learning", cls: "bg-learn/10 text-learn" },
  { icon: Gift, label: "Invite & Earn", href: "/refer", cls: "bg-events/10 text-events" },
  { icon: Sparkles, label: "Unik AI", href: "/ai", cls: "bg-ai/10 text-ai" },
];

const ACCOUNT: Item[] = [
  { icon: CreditCard, label: "Billing & Plan", href: "/settings/billing", cls: "bg-gold/10 text-gold" },
  { icon: Shield, label: "Security", href: "/settings/security", cls: "bg-success/10 text-success" },
  { icon: Languages, label: "Language & region", href: "/settings/language", cls: "bg-analytics/10 text-analytics" },
  { icon: RefreshCw, label: "Sync & Offline", href: "/settings/sync", cls: "bg-community/10 text-community" },
  { icon: Settings, label: "Settings", href: "/settings", cls: "bg-ink-2/10 text-ink-2" },
  {
    icon: LifeBuoy,
    label: "Support",
    href: "/settings",
    cls: "bg-info/10 text-info",
  },
];

function fmtStat(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(Math.round(n));
}

function Tile({ item }: { item: Item }) {
  const Icon = item.icon;
  const inner = (
    <>
      <span className={cn("flex size-10 items-center justify-center rounded-xl", item.cls)}>
        <Icon className="size-5" />
      </span>
      <span className="mt-2 block text-[12px] leading-tight font-semibold">{item.label}</span>
    </>
  );
  const klass =
    "card card-hover flex flex-col items-start p-3.5 text-left focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:outline-none";
  return item.href ? (
    <Link href={item.href} className={klass}>
      {inner}
    </Link>
  ) : (
    <button type="button" onClick={item.onClick} className={klass}>
      {inner}
    </button>
  );
}

function Section({ title, items }: { title: string; items: Item[] }) {
  return (
    <section>
      <h2 className="mb-2 px-1 text-[11px] font-bold tracking-[0.14em] text-ink-3 uppercase">
        {title}
      </h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((i) => (
          <Tile key={i.label} item={i} />
        ))}
      </div>
    </section>
  );
}

export function WorkspaceScreen() {
  const router = useRouter();
  const planId = useStore((s) => s.plan);
  const plan = getPlan(planId);
  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);
  const live = useStore((s) => s.live);
  const conn = useStore((s) => s.conn);

  const [analytics, setAnalytics] = useState<UserAnalyticsSnapshot | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [myBusinesses, setMyBusinesses] = useState<MyBusiness[]>([]);
  const [bizLoading, setBizLoading] = useState(true);
  const [pulse, setPulse] = useState(false);

  const displayName =
    profile.name?.trim() || authUser?.name?.trim() || authUser?.email?.split("@")[0] || "Member";
  const roleLine = [profile.role?.trim(), profile.company?.trim() || business.name?.trim()]
    .filter(Boolean)
    .join(" · ");
  const city = profile.city?.trim() || business.city?.trim() || "";
  const trust =
    typeof profile.trust === "number" && profile.trust > 0
      ? profile.trust
      : analytics?.healthScore ?? null;
  const verified = profile.verified === true || business.gst === true;

  const connCount = useMemo(
    () => Object.values(conn).filter((v) => v === "connected").length,
    [conn],
  );

  const loadAnalytics = useCallback(async (quiet = false) => {
    if (!quiet) setAnalyticsLoading(true);
    const res = await fetchUserAnalytics(30);
    if (res.data) setAnalytics(res.data);
    setAnalyticsLoading(false);
  }, []);

  useEffect(() => {
    if (!authUser?.id) {
      setAnalytics(null);
      setAnalyticsLoading(false);
      return;
    }
    void loadAnalytics();
  }, [authUser?.id, loadAnalytics]);

  useEffect(() => {
    if (!authUser?.id) return;
    let timer: number | undefined;
    const unsub = subscribeUserAnalytics(authUser.id, () => {
      setPulse(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void loadAnalytics(true);
        setPulse(false);
      }, 400);
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, [authUser?.id, loadAnalytics]);

  useEffect(() => {
    let cancelled = false;
    setBizLoading(true);
    void listMyBusinesses(authUser?.id).then((list) => {
      if (cancelled) return;
      setMyBusinesses(list);
      setBizLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [authUser?.id, live, business.id, business.name]);

  const primaryBiz: Pick<MyBusiness, "id" | "name" | "slug" | "category" | "city"> | null =
    myBusinesses[0]
      ? {
          id: myBusinesses[0].id,
          name: myBusinesses[0].name,
          slug: myBusinesses[0].slug,
          category: myBusinesses[0].category,
          city: myBusinesses[0].city,
        }
      : business.name?.trim()
        ? {
            id: business.id || "local",
            name: business.name,
            slug: business.slug || "",
            category: business.category,
            city: business.city,
          }
        : null;

  const stats: { icon: LucideIcon; value: string; label: string; loading?: boolean }[] = [
    {
      icon: Eye,
      value: analytics ? fmtStat(analytics.totalViews) : "—",
      label: "Views",
      loading: analyticsLoading,
    },
    {
      icon: TrendingUp,
      value: analytics ? fmtStat(analytics.engagement) : "—",
      label: "Engage",
      loading: analyticsLoading,
    },
    {
      icon: Package,
      value: analytics
        ? fmtStat(Math.max(analytics.products, analytics.postsPublished))
        : "—",
      label: analytics && analytics.products > 0 ? "Products" : "Posts",
      loading: analyticsLoading,
    },
    {
      icon: Handshake,
      value: analytics
        ? fmtStat(Math.max(analytics.connections, connCount))
        : fmtStat(connCount),
      label: "Network",
      loading: analyticsLoading && !connCount,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="page-title text-xl">Workspace</h1>
          <p className="mt-0.5 text-xs text-ink-3">
            Your live hub — profile, businesses, and real activity.
          </p>
        </div>
        {live && (
          <span className="mt-1 flex shrink-0 items-center gap-1.5 rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">
            <span
              className={cn(
                "size-1.5 rounded-full bg-success",
                pulse && "animate-pulse",
              )}
            />
            Live
          </span>
        )}
      </div>

      {/* Identity — session profile only, never mock */}
      <div className="card bg-gradient-to-br from-brand/10 via-transparent to-ai/8 p-4">
        <div className="flex items-center gap-3">
          <Avatar name={displayName} src={profile.avatarUrl || undefined} size={52} />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[15px] font-extrabold">
              <span className="truncate">{displayName}</span>
              {verified ? <Verified className="size-4 shrink-0" /> : null}
            </p>
            <p className="truncate text-xs text-ink-2">
              {roleLine || (authUser ? "Complete your profile" : "Sign in to personalize")}
              {city ? ` · ${city}` : ""}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {typeof trust === "number" && trust > 0 ? (
                <TrustScore score={trust} />
              ) : (
                <Chip className="text-ink-3">Trust building</Chip>
              )}
              <Chip className="bg-gold/10 font-semibold text-gold">{plan.name} plan</Chip>
              {!bizLoading && myBusinesses.length > 0 && (
                <Chip className="bg-brand/10 font-semibold text-brand">
                  {myBusinesses.length} business{myBusinesses.length === 1 ? "" : "es"}
                </Chip>
              )}
            </div>
          </div>
          <Link href="/profile" className={btn("soft", "sm", "shrink-0")}>
            View
          </Link>
        </div>

        {primaryBiz && (
          <Link
            href={
              primaryBiz.slug
                ? `/businesses/${encodeURIComponent(primaryBiz.slug)}/workspace`
                : "/businesses"
            }
            className="mt-3 flex items-center gap-2.5 rounded-xl border border-line/80 bg-card/60 px-3 py-2.5 transition hover:bg-card"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
              <Building2 className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-bold">{primaryBiz.name}</p>
              <p className="truncate text-[11px] text-ink-3">
                {[primaryBiz.category, primaryBiz.city].filter(Boolean).join(" · ") ||
                  "Open business workspace"}
              </p>
            </div>
            <span className="text-[11px] font-semibold text-brand">Open</span>
          </Link>
        )}

        <Link href="/analytics" className="mt-3 grid grid-cols-4 gap-y-2 border-t border-line pt-3">
          {stats.map((s) => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="text-center">
                <Icon className="mx-auto size-3.5 text-ink-3" />
                <p className="mt-1 flex min-h-[1.15rem] items-center justify-center text-[15px] font-extrabold leading-none tabular-nums">
                  {s.loading ? (
                    <Loader2 className="size-3.5 animate-spin text-ink-3" />
                  ) : (
                    s.value
                  )}
                </p>
                <p className="text-[10px] text-ink-3">{s.label}</p>
              </div>
            );
          })}
        </Link>
        <p className="mt-2 text-center text-[10px] text-ink-3">
          Last 30 days · real activity only · self-views excluded
        </p>
      </div>

      <Section title="Business" items={BUSINESS} />
      <Section title="Grow" items={GROW} />
      <Section title="Account" items={ACCOUNT} />

      <div className="flex flex-wrap gap-3">
        <Link href="/admin" className="card card-hover flex flex-1 items-center gap-3 p-3.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-danger/10 text-danger">
            <ShieldCheck className="size-4.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-bold">Admin console</p>
            <p className="text-[11px] text-ink-3">Platform operations</p>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => {
            void (async () => {
              await signOutUser();
              toast("Signed out", "info");
              router.replace("/login");
            })();
          }}
          className="card card-hover flex flex-1 items-center gap-3 p-3.5 text-left"
        >
          <span className="flex size-9 items-center justify-center rounded-xl bg-card-2 text-ink-2">
            <LogOut className="size-4.5" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-bold">Log out</p>
            <p className="text-[11px] text-ink-3">See you soon</p>
          </div>
        </button>
      </div>
    </div>
  );
}
