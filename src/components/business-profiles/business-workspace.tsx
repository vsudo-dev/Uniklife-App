"use client";

import { Suspense, lazy, useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  ExternalLink,
  Inbox,
  LayoutDashboard,
  Loader2,
  Menu,
  Package,
  PenLine,
  Plus,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Switch } from "@/components/ui/switch";
import { BusinessHoursEditor } from "@/components/business/business-hours-editor";
import { BusinessLocationPicker } from "@/components/business/business-location-picker";
import { PhotoSlot } from "@/components/media/photo-slot";
import { PostCard } from "@/components/feed/post-card";
import { UsernameField } from "@/components/ui/username-field";
import {
  FollowersSection,
  LeadsSection,
  ReviewsSection,
  TeamSection,
} from "@/components/crm/sections";
import { confirmDialog } from "@/lib/confirm";
import {
  deleteBusiness,
  peekMyBusinessFromStore,
  resolveMyBusiness,
  roleLabel,
  setActiveBusinessId,
  type MyBusiness,
} from "@/lib/business-profiles";
import { useMyPlanLabel } from "@/lib/tier-tag";
import { defaultBusinessHours } from "@/lib/business-hours";
import { checkBusinessSlugAvailable, suggestUsername } from "@/lib/usernames";
import {
  computeBusinessMetrics,
  openComposer,
  toast,
  updateUserBusiness,
  useStore,
  type UserBusiness,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { SurfaceGate } from "@/components/ui/surface-gate";
import { BusinessSidebar, workspaceHref } from "./business-sidebar";
import { CataloguePanel } from "@/components/business-profiles/catalogue-panel";
import { LockerPanel } from "@/components/business-profiles/locker-panel";
import { EnquiriesPanel } from "@/components/business-profiles/enquiries-panel";

/* Heavy panels load on demand — keeps first paint light */
const RfqStudio = lazy(() =>
  import("@/components/market/rfq-studio").then((m) => ({ default: m.RfqStudio })),
);

const MOBILE_TABS = [
  { id: "dashboard", label: "Home", icon: LayoutDashboard, tab: undefined as string | undefined },
  { id: "catalog", label: "Catalogue", icon: Package, tab: "catalog" },
  { id: "enquiries", label: "Inbox", icon: Inbox, tab: "enquiries" },
  { id: "crm", label: "CRM", icon: Users, tab: "crm" },
] as const;

export function BusinessWorkspace({ slug }: { slug: string }) {
  const search = useSearchParams();
  const tab = search.get("tab") || "dashboard";
  const authUser = useStore((s) => s.authUser);
  const [business, setBusiness] = useState<MyBusiness | null>(() =>
    peekMyBusinessFromStore(slug, authUser?.id),
  );
  const [loading, setLoading] = useState(() => !peekMyBusinessFromStore(slug, authUser?.id));
  const [refreshing, setRefreshing] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    const peek = peekMyBusinessFromStore(slug, authUser?.id);
    if (peek) {
      setBusiness(peek);
      setLoading(false);
    } else {
      setLoading(true);
    }

    void (async () => {
      if (peek) setRefreshing(true);
      try {
        const b = await resolveMyBusiness(slug, authUser?.id);
        if (!active) return;
        startTransition(() => {
          setBusiness(b);
        });
        if (b) void setActiveBusinessId(b.id, authUser?.id);
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [slug, authUser?.id]);

  useEffect(() => {
    setNavOpen(false);
  }, [tab, slug]);

  useEffect(() => {
    if (!navOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [navOpen]);

  if (loading && !business) {
    return <WorkspaceSkeleton />;
  }

  if (!business) {
    return (
      <EmptyState
        icon={Building2}
        title="Business not found"
        description="You may not be a member of this business, or it was removed."
        action={
          <Link href="/businesses" className={btn("primary", "sm")}>
            All businesses
          </Link>
        }
      />
    );
  }

  return (
    <div className="ub-biz-workspace fixed inset-0 z-30 flex bg-bg">
      <BusinessSidebar
        business={business}
        open={navOpen}
        onClose={() => setNavOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={cn(
            "flex h-13 shrink-0 items-center gap-2 border-b border-line bg-card px-2.5 sm:h-14 sm:gap-3 sm:px-5 lg:px-6",
            "pt-[env(safe-area-inset-top)]",
          )}
        >
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-bg text-ink-2 transition hover:bg-card-2 active:scale-95 lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-[14px] font-extrabold tracking-tight text-ink sm:text-[15px]">
                {tabTitle(tab)}
              </p>
              {refreshing ? (
                <Loader2 className="size-3.5 shrink-0 animate-spin text-ink-3" aria-label="Syncing" />
              ) : null}
            </div>
            <p className="truncate text-[11px] font-medium text-ink-3">
              {business.name}
              {business.city ? ` · ${business.city}` : ""}
            </p>
          </div>
          <Link
            href={`/business/${business.slug}`}
            className={cn(btn("outline", "sm"), "hidden min-h-9 touch-manipulation sm:inline-flex")}
          >
            <ExternalLink className="size-3.5" />
            <span className="hidden md:inline">Public page</span>
            <span className="md:hidden">Public</span>
          </Link>
          <Link
            href={`/business/${business.slug}`}
            className="flex size-10 items-center justify-center rounded-xl border border-line text-ink-2 transition hover:bg-card-2 active:scale-95 sm:hidden"
            aria-label="Public page"
          >
            <ExternalLink className="size-4" />
          </Link>
          <button
            type="button"
            className={cn(btn("primary", "sm"), "hidden min-h-9 touch-manipulation sm:inline-flex")}
            onClick={() => openComposer("product")}
          >
            <Plus className="size-3.5" />
            <span className="hidden md:inline">Add product</span>
            <span className="md:hidden">Add</span>
          </button>
          <button
            type="button"
            className="flex size-10 items-center justify-center rounded-xl bg-brand text-white shadow-soft transition active:scale-95 sm:hidden"
            onClick={() => openComposer("product")}
            aria-label="Add product"
          >
            <Plus className="size-4" />
          </button>
        </header>

        <main
          className={cn(
            "min-h-0 flex-1 overflow-y-auto overscroll-contain bg-bg px-3 py-3 sm:px-5 sm:py-5 lg:px-8",
            /* Room for mobile bottom dock */
            "pb-[max(5.5rem,calc(4.25rem+env(safe-area-inset-bottom)))] lg:pb-8",
          )}
        >
          <div className="mx-auto w-full max-w-5xl">
            <Suspense fallback={<PanelSkeleton />}>
              <WorkspacePanel tab={tab} business={business} />
            </Suspense>
          </div>
        </main>

        {/* Mobile bottom dock — thumb-friendly primary tabs */}
        <nav
          className={cn(
            "fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 backdrop-blur-md lg:hidden",
            "pb-[env(safe-area-inset-bottom)]",
          )}
          aria-label="Workspace shortcuts"
        >
          <div className="mx-auto grid max-w-lg grid-cols-5 gap-0.5 px-1 py-1.5">
            {MOBILE_TABS.map((t) => {
              const active = (t.tab || "dashboard") === tab;
              const Icon = t.icon;
              return (
                <Link
                  key={t.id}
                  href={workspaceHref(business.slug, t.tab)}
                  className={cn(
                    "flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-bold transition",
                    active ? "bg-brand/10 text-brand" : "text-ink-3 active:bg-card-2",
                  )}
                >
                  <Icon className="size-5" strokeWidth={active ? 2.25 : 1.9} />
                  {t.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setNavOpen(true)}
              className="flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-bold text-ink-3 active:bg-card-2"
            >
              <Menu className="size-5" />
              More
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}

function WorkspaceSkeleton() {
  return (
    <div className="fixed inset-0 z-30 flex bg-bg">
      <div className="hidden w-[15.5rem] shrink-0 border-r border-line bg-card p-3 lg:block">
        <div className="h-10 animate-pulse rounded-xl bg-card-2" />
        <div className="mt-3 h-20 animate-pulse rounded-2xl bg-card-2" />
        <div className="mt-5 space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-9 animate-pulse rounded-xl bg-card-2/80" />
          ))}
        </div>
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 items-center gap-2 border-b border-line px-4">
          <div className="size-10 animate-pulse rounded-xl bg-card-2 lg:hidden" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="h-3.5 w-32 animate-pulse rounded bg-card-2" />
            <div className="h-2.5 w-48 animate-pulse rounded bg-card-2/70" />
          </div>
        </div>
        <div className="flex-1 space-y-3 p-4">
          <div className="h-36 animate-pulse rounded-2xl bg-card-2" />
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-2xl bg-card-2" />
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-card-2" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function PanelSkeleton() {
  return (
    <div className="space-y-3 animate-pulse">
      <div className="h-5 w-40 rounded-lg bg-card-2" />
      <div className="h-3 w-64 rounded bg-card-2/80" />
      <div className="mt-4 h-28 rounded-2xl bg-card-2" />
      <div className="h-28 rounded-2xl bg-card-2" />
    </div>
  );
}

function tabTitle(tab: string) {
  const map: Record<string, string> = {
    dashboard: "Dashboard",
    edit: "Edit business",
    catalog: "Catalogue",
    products: "Products",
    services: "Services",
    feed: "Business feed",
    crm: "CRM & leads",
    followers: "Followers",
    reviews: "Reviews",
    team: "Team",
    rfqs: "RFQs & quotes",
    enquiries: "Enquiries",
    analytics: "Analytics",
    locker: "Locker",
    settings: "Settings",
  };
  return map[tab] || tab;
}

function WorkspacePanel({ tab, business }: { tab: string; business: MyBusiness }) {
  /* The sidebar already hides these rows, but ?tab= is in the URL and outlives
     the switch — a bookmark must not walk straight back into the panel. */
  if (tab === "dashboard") return <DashboardPanel business={business} />;
  if (tab === "edit") return <EditBusinessPanel />;
  if (tab === "settings") return <BusinessSettingsPanel business={business} />;
  if (tab === "catalog") return <CataloguePanel business={business} />;
  if (tab === "products")
    return (
      <SurfaceGate surface="products" title="Products">
        <CataloguePanel business={business} kind="product" />
      </SurfaceGate>
    );
  if (tab === "services") return <CataloguePanel business={business} kind="service" />;
  if (tab === "feed") return <FeedPanel business={business} />;
  if (tab === "rfqs")
    return (
      <SurfaceGate surface="requirements" title="RFQs & quotes">
        <Suspense fallback={<PanelSkeleton />}>
          <RfqStudio />
        </Suspense>
      </SurfaceGate>
    );
  if (tab === "enquiries") return <EnquiriesPanel business={business} />;
  if (tab === "crm") return <LeadsSection />;
  if (tab === "followers") return <FollowersSection />;
  if (tab === "reviews") return <ReviewsSection />;
  if (tab === "team") return <TeamSection />;
  if (tab === "locker") return <LockerPanel business={business} />;
  if (tab === "analytics") return <ModulePanel tab={tab} business={business} />;
  // Removed tabs fall through to dashboard if hit via old URL.
  return <DashboardPanel business={business} />;
}

/* ============================== Dashboard ============================== */

function DashboardPanel({ business }: { business: MyBusiness }) {
  // Account-level, not per business — see useMyPlanLabel.
  const planText = useMyPlanLabel();
  const planShort = planText?.replace(" Plan", "") ?? null;
  const products = useStore((s) => s.products);
  const userBusiness = useStore((s) => s.userBusiness);
  const profile = useStore((s) => s.userProfile);
  const dealReviews = useStore((s) => s.dealReviews);
  const responseSamples = useStore((s) => s.responseSamples);
  const replyStats = useStore((s) => s.replyStats);
  const metrics = useMemo(
    () =>
      computeBusinessMetrics({
        products,
        userBusiness,
        userProfile: profile,
        dealReviews,
        responseSamples,
        replyStats,
      }),
    [products, userBusiness, profile, dealReviews, responseSamples, replyStats],
  );

  const cover = business.coverUrl || userBusiness.coverUrl;
  const logo = business.logoUrl || userBusiness.logoUrl || undefined;

  return (
    <div className="space-y-5">
      {/* Hero — modern SaaS profile strip */}
      <section className="overflow-hidden rounded-2xl border border-line bg-card shadow-soft">
        <div
          className="relative h-28 bg-gradient-to-br from-brand/20 via-brand/5 to-card sm:h-32"
          style={
            cover
              ? {
                  backgroundImage: `linear-gradient(to top, rgb(var(--card-rgb, 255 255 255) / 0.15), transparent), url(${cover})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        />
        <div className="px-4 pb-4 sm:px-5 sm:pb-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex min-w-0 items-end gap-3">
              <Avatar
                name={business.name}
                src={logo}
                size={64}
                shape="squircle"
                className="-mt-10 ring-[3px] ring-card shadow-soft sm:-mt-12"
              />
              <div className="min-w-0 flex-1 pb-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="truncate text-[1.2rem] font-extrabold tracking-tight text-ink sm:text-[1.35rem]">
                    {business.name}
                  </h1>
                  {(business.verified || userBusiness.gst) && (
                    <Verified className="size-5 shrink-0" />
                  )}
                  {planShort ? (
                    <Chip className="bg-brand/10 text-[10px] font-bold text-brand">
                      {planShort}
                    </Chip>
                  ) : null}
                </div>
                <p className="mt-0.5 truncate text-[13px] font-semibold text-brand">
                  @{business.slug}
                </p>
                <p className="truncate text-[12px] font-medium text-ink-3">
                  {business.industry || business.category || "Business"}
                  {business.city ? ` · ${business.city}` : ""}
                  {" · "}
                  {roleLabel(business.role)}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href={`/business/${business.slug}`}
                className={cn(btn("outline", "sm"), "min-h-9 flex-1 justify-center sm:flex-none")}
              >
                <ExternalLink className="size-3.5" /> View public
              </Link>
              <Link
                href={`/businesses/${business.slug}/workspace?tab=edit`}
                className={cn(btn("primary", "sm"), "min-h-9 flex-1 justify-center sm:flex-none")}
              >
                <PenLine className="size-3.5" /> Edit business
              </Link>
            </div>
          </div>
          {(business.blurb || userBusiness.blurb) && (
            <p className="mt-3 max-w-2xl text-[13px] leading-relaxed text-ink-2">
              {userBusiness.blurb || business.blurb}
            </p>
          )}
        </div>
      </section>

      {/* KPI grid */}
      <section>
        <div className="mb-2.5 flex items-end justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-extrabold tracking-tight text-ink">Performance</h2>
            <p className="text-[12px] text-ink-3">Live signals for this business</p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <Metric label="Catalogue" value={String(metrics.productCount)} hint="Live listings" />
          <Metric
            label="Rating"
            value={metrics.rating != null ? metrics.rating.toFixed(1) : "—"}
            hint={metrics.reviewCount ? `${metrics.reviewCount} reviews` : "No reviews yet"}
          />
          <Metric label="Response" value={metrics.responseLabel} hint="From messages" />
          <Metric label="Reply rate" value={`${metrics.responseRate}%`} hint="Threads answered" />
          <Metric label="Followers" value={business.followerCount} hint="Business-scoped" />
          <Metric label="Fans" value={business.fanCount} hint="Business-scoped" />
          <Metric label="Trust" value={business.trustScore || "—"} hint="Trust score" />
          <Metric
            label="Plan"
            value={planShort ?? "—"}
            // Billing is per account; every workspace this person owns is on it.
            hint="Your account"
          />
        </div>
      </section>

      {/* Quick actions — CRM-style shortcuts */}
      <section>
        <h2 className="mb-2.5 text-[14px] font-extrabold tracking-tight text-ink">Quick actions</h2>
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <QuickCard
            title="Catalogue"
            sub="Products & services"
            href={`/businesses/${business.slug}/workspace?tab=catalog`}
            icon={<Package className="size-4" />}
            cls="bg-brand/10 text-brand"
          />
          <QuickCard
            title="Enquiries"
            sub="Inbound buyer leads"
            href={`/businesses/${business.slug}/workspace?tab=enquiries`}
            icon={<Plus className="size-4" />}
            cls="bg-brand/10 text-brand"
          />
          <QuickCard
            title="CRM & leads"
            sub="Pipeline & contacts"
            href={`/businesses/${business.slug}/workspace?tab=crm`}
            icon={<Star className="size-4" />}
            cls="bg-brand/10 text-brand"
          />
          <QuickCard
            title="RFQs & quotes"
            sub="Respond to buyers"
            href={`/businesses/${business.slug}/workspace?tab=rfqs`}
            icon={<PenLine className="size-4" />}
            cls="bg-brand/10 text-brand"
          />
          <QuickCard
            title="Edit business"
            sub="Logo, hours, GST, map"
            href={`/businesses/${business.slug}/workspace?tab=edit`}
            icon={<PenLine className="size-4" />}
            cls="bg-brand/10 text-brand"
          />
          <QuickCard
            title="Team"
            sub="Roles & access"
            href={`/businesses/${business.slug}/workspace?tab=team`}
            icon={<Building2 className="size-4" />}
            cls="bg-brand/10 text-brand"
          />
        </div>
      </section>
    </div>
  );
}

/* ============================== Edit business ============================== */

function EditBusinessPanel() {
  const business = useStore((s) => s.userBusiness);
  const products = useStore((s) => s.products);
  const profile = useStore((s) => s.userProfile);
  const dealReviews = useStore((s) => s.dealReviews);
  const responseSamples = useStore((s) => s.responseSamples);
  const replyStats = useStore((s) => s.replyStats);
  const metrics = useMemo(
    () =>
      computeBusinessMetrics({
        products,
        userBusiness: business,
        userProfile: profile,
        dealReviews,
        responseSamples,
        replyStats,
      }),
    [products, business, profile, dealReviews, responseSamples, replyStats],
  );

  const [form, setForm] = useState<UserBusiness>(() => ({
    ...business,
    slug: business.slug || suggestUsername(business.name || "business"),
    hours: business.hours ?? defaultBusinessHours(),
  }));
  const [slugOk, setSlugOk] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      ...business,
      slug: business.slug || suggestUsername(business.name || "business"),
      hours: business.hours ?? defaultBusinessHours(),
    });
  }, [business]);

  function set<K extends keyof UserBusiness>(key: K, value: UserBusiness[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function save() {
    if (!form.name.trim()) {
      toast("Business name is required", "danger");
      return;
    }
    setSaving(true);
    try {
      const desiredSlug = form.slug || suggestUsername(form.name);
      const chk = await checkBusinessSlugAvailable(desiredSlug, form.id);
      if (!chk.available) {
        toast(chk.error || "Business username not available", "danger");
        return;
      }
      await updateUserBusiness({
        ...form,
        name: form.name.trim(),
        slug: chk.normalized,
        category: form.category.trim(),
        city: form.city.trim(),
        blurb: form.blurb.trim(),
        website: form.website.trim().replace(/^https?:\/\//, ""),
        phone: form.phone.trim(),
        email: form.email.trim(),
        address: form.address?.trim() || "",
        years: Number.isFinite(form.years) ? Math.max(0, Math.round(form.years)) : 0,
        hours: form.hours ?? defaultBusinessHours(),
        lat: form.lat ?? null,
        lng: form.lng ?? null,
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 shadow-soft sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0">
          <h2 className="text-[16px] font-extrabold tracking-tight text-ink">Edit business</h2>
          <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-3">
            Same listing as directory, public page and marketplace — updates go live on save.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !slugOk}
          className={cn(
            btn("primary", "sm", "disabled:opacity-40"),
            "min-h-10 w-full touch-manipulation justify-center sm:w-auto",
          )}
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>

      <div className="space-y-4 rounded-2xl border border-line bg-card p-3.5 shadow-soft sm:p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <PhotoSlot
            slot="business_logo"
            url={form.logoUrl}
            mode="card"
            size={80}
            onChange={(url) => {
              const next = url ?? "";
              set("logoUrl", next);
              updateUserBusiness({ logoUrl: next }, { silent: true });
            }}
          />
          <PhotoSlot
            slot="business_cover"
            url={form.coverUrl}
            mode="card"
            onChange={(url) => {
              const next = url ?? "";
              set("coverUrl", next);
              updateUserBusiness({ coverUrl: next }, { silent: true });
            }}
          />
        </div>

        <div className="rounded-xl border border-line bg-card-2/40 p-3">
          <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
            Public performance (auto)
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <MiniStat label="Products" value={String(metrics.productCount)} />
            <MiniStat
              label="Rating"
              value={metrics.rating != null ? metrics.rating.toFixed(1) : "—"}
            />
            <MiniStat label="Response" value={metrics.responseLabel} />
            <MiniStat label="Reply rate" value={`${metrics.responseRate}%`} />
          </div>
        </div>

        <Field label="Business name">
          <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <UsernameField
          kind="business"
          value={form.slug || suggestUsername(form.name || "business")}
          excludeId={form.id}
          onChange={(s) => set("slug", s)}
          onValidityChange={setSlugOk}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category / industry">
            <input className="input" value={form.category} onChange={(e) => set("category", e.target.value)} />
          </Field>
          <Field label="City">
            <input className="input" value={form.city} onChange={(e) => set("city", e.target.value)} />
          </Field>
        </div>
        <Field label="About">
          <textarea
            className="input min-h-24 resize-y"
            value={form.blurb}
            onChange={(e) => set("blurb", e.target.value)}
          />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
          <Field label="Website">
            <input className="input" value={form.website} onChange={(e) => set("website", e.target.value)} />
          </Field>
          <Field label="Phone">
            <input className="input" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label="Email">
            <input className="input" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
          </Field>
        </div>
        <Field label="Years in business">
          <input
            className="input max-w-[8rem]"
            type="number"
            min={0}
            value={form.years}
            onChange={(e) => set("years", Number(e.target.value))}
          />
        </Field>

        <BusinessLocationPicker
          value={{
            lat: form.lat ?? null,
            lng: form.lng ?? null,
            address: form.address || "",
            city: form.city,
          }}
          onChange={(loc) => {
            setForm((f) => ({
              ...f,
              lat: loc.lat,
              lng: loc.lng,
              address: loc.address ?? f.address,
              city: loc.city?.trim() ? loc.city : f.city,
            }));
          }}
        />

        <BusinessHoursEditor
          value={form.hours ?? defaultBusinessHours()}
          onChange={(hours) => set("hours", hours)}
        />

        <div className="grid gap-2 sm:grid-cols-2">
          <ToggleRow
            label="GST verified"
            description="Shown on directory and public page"
            checked={form.gst}
            onChange={(v) => set("gst", v)}
          />
          <ToggleRow
            label="Exporter"
            description="Export-ready badge"
            checked={form.exporter}
            onChange={(v) => set("exporter", v)}
          />
        </div>

        <button
          type="button"
          onClick={save}
          className={cn(btn("primary", "md"), "min-h-11 w-full touch-manipulation sm:w-auto")}
        >
          Save business
        </button>
      </div>
    </div>
  );
}

/* ============================== Settings ============================== */

/**
 * Workspace settings — plan/role summary + danger zone.
 * Delete lives here (not on /businesses list) so owners open the workspace first.
 */
function BusinessSettingsPanel({ business }: { business: MyBusiness }) {
  // Account-level, not per business — see useMyPlanLabel.
  const planText = useMyPlanLabel();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  const canDelete = business.role === "owner" || business.role === "co_owner";
  const editHref = workspaceHref(business.slug || business.id, "edit");
  const publicHref = business.slug
    ? `/business/${encodeURIComponent(business.slug)}`
    : `/business/${encodeURIComponent(business.id)}`;

  async function handleDelete() {
    if (!canDelete || !/^[0-9a-f-]{36}$/i.test(business.id)) {
      toast("Only the owner can delete this business profile", "danger");
      return;
    }
    const ok = await confirmDialog({
      title: `Delete “${business.name}”?`,
      description:
        "Removes this business profile from Unikbiz. Your personal account is not deleted. Products and listings for this business are hidden.",
      detail: business.name,
      tone: "danger",
      confirmLabel: "Delete business",
    });
    if (!ok) return;
    setDeleting(true);
    const res = await deleteBusiness(business.id, { hard: false });
    setDeleting(false);
    if (!res.ok) {
      toast(res.error || "Could not delete business", "danger");
      return;
    }
    toast(`${business.name} deleted`, "success");
    router.push("/businesses");
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-card p-4 shadow-soft sm:p-5">
        <h2 className="text-[16px] font-extrabold tracking-tight text-ink">Settings</h2>
        <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-3">
          Workspace preferences and account actions for {business.name || "this business"}.
        </p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          <Chip className="bg-brand/10 font-semibold text-brand">{roleLabel(business.role)}</Chip>
          {planText ? (
            <Chip className="bg-card-2 font-semibold text-ink-2">{planText}</Chip>
          ) : null}
          {business.verified && (
            <Chip className="bg-success/10 font-semibold text-success">Verified</Chip>
          )}
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <Link href={editHref} className={cn(btn("soft", "sm"), "justify-center")}>
            <PenLine className="size-3.5" />
            Edit business profile
          </Link>
          <Link href={publicHref} className={cn(btn("outline", "sm"), "justify-center")}>
            <ExternalLink className="size-3.5" />
            View public page
          </Link>
        </div>
      </div>

      <div className="rounded-2xl border border-danger/25 bg-card p-4 shadow-soft sm:p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
            <AlertTriangle className="size-[18px]" strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[14px] font-bold tracking-tight text-ink">Danger zone</h3>
            <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">
              Deleting removes this business profile from Unikbiz. Your personal account stays
              intact. This cannot be undone from the app.
            </p>

            {canDelete ? (
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDelete()}
                className={cn(
                  btn("outline", "sm"),
                  "mt-3.5 border-danger/40 text-danger hover:bg-danger/8 hover:border-danger/60",
                )}
              >
                {deleting ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Trash2 className="size-3.5" />
                )}
                {deleting ? "Deleting…" : "Delete business"}
              </button>
            ) : (
              <p className="mt-3 text-[12px] font-medium text-ink-3">
                Only the owner can delete this business profile.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================== Feed ============================== */

function FeedPanel({ business }: { business: MyBusiness }) {
  const posts = useStore((s) => s.posts);
  const mine = useMemo(() => {
    const names = new Set([business.name].filter(Boolean));
    return posts.filter(
      (p) => names.has(p.author.company) || names.has(p.author.name),
    );
  }, [posts, business.name]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-extrabold tracking-tight">Business feed</h2>
          <p className="text-[12px] text-ink-3">Posts associated with {business.name}</p>
        </div>
        <button type="button" className={btn("primary", "sm")} onClick={() => openComposer("update")}>
          <Plus className="size-3.5" /> New post
        </button>
      </div>
      {mine.length === 0 ? (
        <EmptyState
          title="No business posts yet"
          description="Share announcements, products, hiring and achievements as this business."
          action={
            <button type="button" className={btn("primary", "sm")} onClick={() => openComposer("update")}>
              Create post
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {mine.map((p) => (
            <PostCard key={p.id} post={p} />
          ))}
        </div>
      )}
    </div>
  );
}


/* ============================== Other modules ============================== */

function ModulePanel({ tab, business }: { tab: string; business: MyBusiness }) {
  // Account-level, not per business — see useMyPlanLabel.
  const planText = useMyPlanLabel();
  const copy: Record<
    string,
    { title: string; body: string; cta?: { label: string; href?: string; action?: () => void } }
  > = {
    analytics: {
      title: "Analytics",
      body: "Followers, fans, orders, revenue and growth for this business.",
      cta: { label: "Open analytics", href: "/analytics" },
    },
  };
  const m = copy[tab] || { title: tab, body: "Module for this business." };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[16px] font-extrabold tracking-tight text-ink">{m.title}</h2>
        <p className="mt-1 text-[13px] leading-relaxed text-ink-3">{m.body}</p>
      </div>
      <div className="rounded-2xl border border-line bg-card p-5 shadow-soft">
        <div className="flex flex-wrap gap-1.5">
          <Chip className="bg-brand/10 font-semibold text-brand">{business.name}</Chip>
          <Chip className="bg-bg font-semibold text-ink-2">{roleLabel(business.role)}</Chip>
          {planText ? (
            <Chip className="bg-bg font-semibold text-ink-2">{planText}</Chip>
          ) : null}
        </div>
        {m.cta && (
          <div className="mt-4">
            {m.cta.href ? (
              <Link href={m.cta.href} className={btn("primary", "sm")}>
                {m.cta.label}
              </Link>
            ) : (
              <button type="button" className={btn("primary", "sm")} onClick={m.cta.action}>
                {m.cta.label}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================== UI bits ============================== */

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-line bg-card p-3.5 shadow-soft sm:p-4">
      <p className="text-[10px] font-bold tracking-[0.06em] text-ink-3 uppercase">{label}</p>
      <p className="mt-1.5 truncate text-[1.25rem] font-extrabold tracking-tight tabular-nums text-ink">
        {value}
      </p>
      {hint ? <p className="mt-0.5 truncate text-[11px] font-medium text-ink-3">{hint}</p> : null}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-card px-2.5 py-2">
      <p className="text-[10px] font-bold text-ink-3">{label}</p>
      <p className="text-[13px] font-extrabold tabular-nums text-ink">{value}</p>
    </div>
  );
}

function QuickCard({
  title,
  sub,
  href,
  icon,
  cls,
}: {
  title: string;
  sub: string;
  href: string;
  icon: React.ReactNode;
  cls: string;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "flex min-h-[4.75rem] items-start gap-3 rounded-2xl border border-line bg-card p-3.5 shadow-soft",
        "transition hover:border-brand/25 hover:shadow-lift active:scale-[0.99]",
      )}
    >
      <span
        className={cn(
          "flex size-10 shrink-0 items-center justify-center rounded-xl",
          cls,
        )}
      >
        {icon}
      </span>
      <span className="min-w-0 pt-0.5">
        <span className="block text-[13px] font-extrabold tracking-tight text-ink">{title}</span>
        <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-3">{sub}</span>
      </span>
    </Link>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[12px] font-semibold text-ink-2">{label}</span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold">{label}</p>
        <p className="text-[11px] text-ink-3">{description}</p>
      </div>
      <Switch on={checked} onToggle={() => onChange(!checked)} label={label} />
    </div>
  );
}
