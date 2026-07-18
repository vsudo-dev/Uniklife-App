"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RfqQuotesModal } from "@/components/market/rfq-quotes-modal";
import { EnquiriesPanel } from "@/components/business-profiles/enquiries-panel";
import {
  loadMyRfqs,
  RFQ_STAGE_CLS,
  RFQ_STAGE_LABEL,
  type Rfq as LiveRfq,
} from "@/lib/rfq";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Building2,
  ExternalLink,
  Loader2,
  Menu,
  Package,
  PenLine,
  Plus,
  Star,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Switch } from "@/components/ui/switch";
import { ProductCard } from "@/components/market/market-cards";
import { MarketplaceScreen } from "@/components/market/marketplace-screen";
import { BusinessHoursEditor } from "@/components/business/business-hours-editor";
import { BusinessLocationPicker } from "@/components/business/business-location-picker";
import { PhotoSlot } from "@/components/media/photo-slot";
import { PostCard } from "@/components/feed/post-card";
import { UsernameField } from "@/components/ui/username-field";
import {
  AiSection,
  CommunitySection,
  ContentSection,
  DocumentsSection,
  EventsSection,
  FollowersSection,
  LeadsSection,
  LearningSection,
  ReviewsSection,
  SubscriptionSection,
  TeamSection,
} from "@/components/crm/sections";
import {
  listMyBusinesses,
  planLabel,
  roleLabel,
  setActiveBusinessId,
  type MyBusiness,
} from "@/lib/business-profiles";
import { defaultBusinessHours } from "@/lib/business-hours";
import { checkBusinessSlugAvailable, suggestUsername } from "@/lib/usernames";
import {
  computeBusinessMetrics,
  openComposer,
  productLiveRating,
  toast,
  updateUserBusiness,
  useStore,
  type UserBusiness,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { BusinessSidebar } from "./business-sidebar";

export function BusinessWorkspace({ slug }: { slug: string }) {
  const search = useSearchParams();
  const tab = search.get("tab") || "dashboard";
  const authUser = useStore((s) => s.authUser);
  const [business, setBusiness] = useState<MyBusiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      const list = await listMyBusinesses(authUser?.id);
      if (!active) return;
      const b =
        list.find((x) => x.slug === slug || x.id === slug) ||
        list.find((x) => x.slug.startsWith(slug));
      setBusiness(b ?? null);
      if (b) void setActiveBusinessId(b.id, authUser?.id);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [slug, authUser?.id]);

  /* Close drawer when tab/slug changes (navigation) */
  useEffect(() => {
    setNavOpen(false);
  }, [tab, slug]);

  /* Lock body scroll while mobile drawer is open */
  useEffect(() => {
    if (!navOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [navOpen]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center gap-2 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading workspace…
      </div>
    );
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
    /* Full business chrome — app sidebar/rail are hidden by layout when this route is active */
    <div className="fixed inset-0 z-30 flex bg-bg">
      <BusinessSidebar
        business={business}
        open={navOpen}
        onClose={() => setNavOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={cn(
            "flex h-14 shrink-0 items-center gap-2 border-b border-line/70 bg-card/50 px-3 backdrop-blur-sm sm:gap-3 sm:px-5 lg:px-6",
            "pt-[env(safe-area-inset-top)]",
          )}
        >
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            className="flex size-10 shrink-0 items-center justify-center rounded-xl text-ink-2 transition hover:bg-card-2 active:scale-95 lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="size-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-bold tracking-tight sm:text-[15px]">
              {tabTitle(tab)}
            </p>
            <p className="truncate text-[11px] text-ink-3">{business.name}</p>
          </div>
          <Link
            href={`/business/${business.slug}`}
            className={cn(btn("outline", "sm"), "hidden touch-manipulation sm:inline-flex")}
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
            className={cn(btn("market", "sm"), "hidden touch-manipulation sm:inline-flex")}
            onClick={() => openComposer("product")}
          >
            <Plus className="size-3.5" />
            <span className="hidden md:inline">Add product</span>
            <span className="md:hidden">Add</span>
          </button>
          <button
            type="button"
            className="flex size-10 items-center justify-center rounded-xl bg-market text-white shadow-soft transition active:scale-95 sm:hidden"
            onClick={() => openComposer("product")}
            aria-label="Add product"
          >
            <Plus className="size-4" />
          </button>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5 sm:py-5 lg:px-8">
          <div className="mx-auto w-full max-w-5xl pb-[max(4rem,env(safe-area-inset-bottom))]">
            <WorkspacePanel tab={tab} business={business} />
          </div>
        </main>
      </div>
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
    marketplace: "Marketplace",
    feed: "Business feed",
    crm: "CRM & leads",
    followers: "Followers",
    reviews: "Reviews",
    content: "Content",
    community: "Communities",
    team: "Team",
    rfqs: "RFQs & quotes",
    events: "Events",
    learning: "Learning",
    analytics: "Analytics",
    ai: "AI Assistant",
    documents: "Documents",
    subscription: "Subscription",
    billing: "Billing",
    settings: "Settings",
  };
  return map[tab] || tab;
}

function WorkspacePanel({ tab, business }: { tab: string; business: MyBusiness }) {
  if (tab === "dashboard") return <DashboardPanel business={business} />;
  if (tab === "edit" || tab === "settings") return <EditBusinessPanel />;
  if (tab === "catalog" || tab === "products") return <CatalogPanel business={business} />;
  if (tab === "marketplace") return <MarketplacePanel />;
  if (tab === "feed") return <FeedPanel business={business} />;
  if (tab === "rfqs") return <RfqsPanel />;
  if (tab === "enquiries") return <EnquiriesPanel business={business} />;
  if (tab === "services") return <ServicesPanel business={business} />;
  /* Business CRM — the real sections (shared with /crm, always in sync). */
  if (tab === "crm") return <LeadsSection />;
  if (tab === "followers") return <FollowersSection />;
  if (tab === "reviews") return <ReviewsSection />;
  if (tab === "content") return <ContentSection />;
  if (tab === "community") return <CommunitySection />;
  if (tab === "team") return <TeamSection />;
  if (tab === "events") return <EventsSection />;
  if (tab === "learning") return <LearningSection />;
  if (tab === "ai") return <AiSection />;
  if (tab === "documents") return <DocumentsSection />;
  if (tab === "subscription") return <SubscriptionSection />;
  if (tab === "billing" || tab === "analytics") {
    return <ModulePanel tab={tab} business={business} />;
  }
  return <DashboardPanel business={business} />;
}

/* ============================== Dashboard ============================== */

function DashboardPanel({ business }: { business: MyBusiness }) {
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

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="card overflow-hidden">
        <div
          className="h-24 bg-gradient-to-r from-market/25 via-brand/10 to-analytics/15 sm:h-28 md:h-32"
          style={
            business.coverUrl || userBusiness.coverUrl
              ? {
                  backgroundImage: `url(${business.coverUrl || userBusiness.coverUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        />
        <div className="p-3.5 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
            <div className="flex min-w-0 items-end gap-3">
              <Avatar
                name={business.name}
                src={business.logoUrl || userBusiness.logoUrl || undefined}
                size={56}
                shape="squircle"
                className="-mt-10 ring-4 ring-card sm:size-16 sm:-mt-12"
              />
              <div className="min-w-0 flex-1 pb-0.5">
                <h1 className="flex items-center gap-1.5 text-lg font-extrabold tracking-tight sm:text-xl">
                  <span className="truncate">{business.name}</span>
                  {(business.verified || userBusiness.gst) && (
                    <Verified className="size-4 shrink-0 sm:size-5" />
                  )}
                </h1>
                <p className="truncate text-[12px] font-semibold text-brand sm:text-[13px]">
                  @{business.slug}
                </p>
                <p className="truncate text-[12px] text-ink-3 sm:text-[13px]">
                  {business.industry || business.category}
                  {business.city ? ` · ${business.city}` : ""} · {roleLabel(business.role)}
                </p>
              </div>
            </div>
            <Link
              href={`/businesses/${business.slug}/workspace?tab=edit`}
              className={cn(btn("primary", "sm"), "min-h-11 w-full touch-manipulation justify-center sm:min-h-8 sm:w-auto")}
            >
              <PenLine className="size-3.5" /> Edit business
            </Link>
          </div>
          {(business.blurb || userBusiness.blurb) && (
            <p className="mt-3 text-[13px] leading-relaxed text-ink-2">
              {userBusiness.blurb || business.blurb}
            </p>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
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
        <Metric label="Plan" value={planLabel(business.planKey).replace(" Plan", "")} hint="This business" />
      </div>

      <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
        <QuickCard
          title="Catalogue"
          sub="Add and manage products"
          href={`/businesses/${business.slug}/workspace?tab=catalog`}
          icon={<Package className="size-5" />}
          cls="bg-market/10 text-market"
        />
        <QuickCard
          title="Marketplace"
          sub="RFQs, orders, discovery"
          href={`/businesses/${business.slug}/workspace?tab=marketplace`}
          icon={<Star className="size-5" />}
          cls="bg-brand/10 text-brand"
        />
        <QuickCard
          title="Edit business"
          sub="Logo, hours, location, GST"
          href={`/businesses/${business.slug}/workspace?tab=edit`}
          icon={<PenLine className="size-5" />}
          cls="bg-analytics/10 text-analytics"
        />
      </div>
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
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-[15px] font-extrabold tracking-tight sm:text-[16px]">Edit business</h2>
          <p className="text-[12px] text-ink-3">
            Same listing as directory, public page and marketplace — updates go live on save.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || !slugOk}
          className={cn(
            btn("primary", "sm", "disabled:opacity-40"),
            "min-h-11 w-full touch-manipulation justify-center sm:min-h-8 sm:w-auto",
          )}
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
      </div>

      <div className="card space-y-4 p-3.5 sm:p-5">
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

/* ============================== Catalogue ============================== */

function CatalogPanel({ business }: { business: MyBusiness }) {
  const products = useStore((s) => s.products);
  const dealReviews = useStore((s) => s.dealReviews);
  const userBusiness = useStore((s) => s.userBusiness);
  const company = useStore((s) => s.userProfile.company);

  const mine = useMemo(() => {
    const names = new Set(
      [business.name, userBusiness.name, company, "Unik Ventures"].filter(Boolean),
    );
    return products.filter((p) => names.has(p.seller));
  }, [products, business.name, userBusiness.name, company]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-extrabold tracking-tight">Catalogue</h2>
          <p className="text-[12px] text-ink-3">
            {mine.length} product{mine.length === 1 ? "" : "s"} for {business.name}
          </p>
        </div>
        <button type="button" className={btn("market", "sm")} onClick={() => openComposer("product")}>
          <Plus className="size-3.5" /> Add product
        </button>
      </div>

      {mine.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No products listed"
          description="Add products to your catalogue — they appear in marketplace and on your public business page."
          action={
            <button type="button" className={btn("market", "sm")} onClick={() => openComposer("product")}>
              <Plus className="size-3.5" /> Add first product
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {mine.map((p) => {
            const live = productLiveRating(p.id, dealReviews, p.rating);
            return (
              <ProductCard
                key={p.id}
                product={{
                  ...p,
                  rating: live.count > 0 ? live.rating : p.rating,
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

function ServicesPanel({ business }: { business: MyBusiness }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-extrabold tracking-tight">Services</h2>
          <p className="text-[12px] text-ink-3">Service offerings for {business.name}</p>
        </div>
        <button type="button" className={btn("market", "sm")} onClick={() => openComposer("product")}>
          <Plus className="size-3.5" /> Add service
        </button>
      </div>
      <EmptyState
        icon={Package}
        title="List services as catalogue items"
        description="Use Add product/service to publish offerings under this business name."
        action={
          <button type="button" className={btn("market", "sm")} onClick={() => openComposer("product")}>
            Add listing
          </button>
        }
      />
    </div>
  );
}

/* ============================== Marketplace ============================== */

function MarketplacePanel() {
  return (
    <div className="space-y-3">
      <div>
        <h2 className="text-[16px] font-extrabold tracking-tight">Marketplace</h2>
        <p className="text-[12px] text-ink-3">
          Full marketplace inside this business workspace — products, suppliers, RFQs.
        </p>
      </div>
      <MarketplaceScreen />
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

/* ============================== RFQs ============================== */

function RfqsPanel() {
  const authUser = useStore((s) => s.authUser);
  const [rows, setRows] = useState<LiveRfq[]>([]);
  const [loading, setLoading] = useState(true);
  const [openRfq, setOpenRfq] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!authUser?.id) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setRows(await loadMyRfqs(authUser.id));
    setLoading(false);
  }, [authUser?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-extrabold tracking-tight">My requirements</h2>
          <p className="text-[12px] text-ink-3">
            Review quotations, award a supplier, track the work and rate it
          </p>
        </div>
        <button type="button" className={btn("market", "sm")} onClick={() => openComposer("requirement")}>
          <Plus className="size-3.5" /> Post requirement
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-ink-3">
          <Loader2 className="size-4 animate-spin" />
          <span className="text-[13px]">Loading…</span>
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          title="No requirements yet"
          description="Post what you need — suppliers send quotations straight to your Messages."
        />
      ) : (
        <div className="card divide-y divide-line">
          {rows.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setOpenRfq(r.id)}
              className="flex w-full flex-wrap items-center justify-between gap-2 p-3.5 text-left transition hover:bg-card-2"
            >
              <div className="min-w-0">
                <p className="truncate text-[13px] font-bold">{r.title}</p>
                <p className="text-[11px] text-ink-3">
                  {[r.category, r.city, r.budget].filter(Boolean).join(" · ")}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Chip className="bg-market/10 font-semibold text-market">
                  {r.quoteCount} quote{r.quoteCount === 1 ? "" : "s"}
                </Chip>
                <Chip className={cn("font-semibold", RFQ_STAGE_CLS[r.status])}>
                  {RFQ_STAGE_LABEL[r.status]}
                </Chip>
              </div>
            </button>
          ))}
        </div>
      )}

      {openRfq && (
        <RfqQuotesModal
          open={!!openRfq}
          onClose={() => setOpenRfq(null)}
          rfqId={openRfq}
          onChanged={() => void load()}
        />
      )}
    </div>
  );
}

/* ============================== Other modules ============================== */

function ModulePanel({ tab, business }: { tab: string; business: MyBusiness }) {
  const copy: Record<string, { title: string; body: string; cta?: { label: string; href?: string; action?: () => void } }> = {
    crm: {
      title: "CRM & leads",
      body: "Leads, contacts, customers, deals and tasks for this business. Pipeline tools expand here.",
      cta: { label: "Post a requirement", action: () => openComposer("requirement") },
    },
    team: {
      title: "Team",
      body: "Invite owner, admin, manager, sales, marketing, finance, support and custom roles to this business.",
    },
    subscription: {
      title: "Subscription",
      body: `${planLabel(business.planKey)} for this business — storage, AI credits, team and catalogue limits are independent of your personal plan.`,
      cta: { label: "View pricing", href: "/pricing" },
    },
    billing: {
      title: "Billing",
      body: "Invoices and payment methods. Managed under account billing for now.",
      cta: { label: "Open billing", href: "/settings/billing" },
    },
    analytics: {
      title: "Analytics",
      body: "Followers, fans, orders, revenue and growth for this business.",
      cta: { label: "Open analytics", href: "/analytics" },
    },
    ai: {
      title: "AI Assistant",
      body: "Business copilot for sales, catalogue and ops — opens Unik AI in business context.",
      cta: { label: "Open Unik AI", href: "/ai" },
    },
    events: {
      title: "Events",
      body: "Host and manage events as this business.",
      cta: { label: "Browse events", href: "/events" },
    },
    learning: {
      title: "Learning",
      body: "Courses and training for your team.",
      cta: { label: "Open learning", href: "/learning" },
    },
  };
  const m = copy[tab] || { title: tab, body: "Module for this business." };

  return (
    <div className="space-y-4">
      <h2 className="text-[16px] font-extrabold tracking-tight">{m.title}</h2>
      <div className="card p-5">
        <p className="text-[13px] leading-relaxed text-ink-2">{m.body}</p>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Chip className="bg-market/10 font-semibold text-market">{business.name}</Chip>
          <Chip className="bg-card-2 font-semibold">{roleLabel(business.role)}</Chip>
          <Chip className="bg-card-2 font-semibold">{planLabel(business.planKey)}</Chip>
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
    <div className="card p-3 sm:p-3.5">
      <p className="text-[10px] font-semibold tracking-wide text-ink-3 uppercase sm:text-[11px]">
        {label}
      </p>
      <p className="mt-1 truncate text-[16px] font-extrabold tracking-tight tabular-nums sm:text-[18px]">
        {value}
      </p>
      {hint && <p className="mt-0.5 truncate text-[10px] text-ink-3">{hint}</p>}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-card px-2.5 py-2">
      <p className="text-[10px] text-ink-3">{label}</p>
      <p className="text-[13px] font-bold tabular-nums">{value}</p>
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
      className="card card-hover flex min-h-[4.5rem] items-start gap-3 p-3.5 touch-manipulation active:scale-[0.99] sm:p-4"
    >
      <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", cls)}>
        {icon}
      </span>
      <span className="min-w-0">
        <span className="block text-[13px] font-bold">{title}</span>
        <span className="block text-[11px] leading-snug text-ink-3">{sub}</span>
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
