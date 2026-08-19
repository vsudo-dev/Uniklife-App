"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  Award,
  Building2,
  CheckCircle2,
  Clock,
  Download,
  Globe,
  Handshake,
  Link as LinkIcon,
  Mail,
  MapPin,
  MessageSquare,
  GraduationCap,
  Package,
  PenLine,
  Phone,
  Play,
  Rocket,
  Share2,
  Sparkles,
  Star,
  Users,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TrustBadge, TrustScore, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { CountUp } from "@/components/ui/count-up";
import { Field, Modal } from "@/components/ui/modal";
import { UsernameField } from "@/components/ui/username-field";
import { PhotoSlot } from "@/components/media/photo-slot";
import { ProgressRing } from "@/components/ui/progress-ring";
import { Switch } from "@/components/ui/switch";
import {
  StickyProfileNav,
  useHeroPassed,
  type ProfileSection,
} from "@/components/profile/sticky-profile-nav";
import { UserAnalyticsDashboard } from "@/components/analytics/user-analytics-dashboard";
import { PostCard } from "@/components/feed/post-card";
import { ProductCard } from "@/components/market/market-cards";
import { ProductModal } from "@/components/business-profiles/product-modal";
import type { Product } from "@/lib/mock";
import type { Listing } from "@/lib/catalogue";
import {
  computeBusinessMetrics,
  openComposer,
  productLiveRating,
  toast,
  updateUserProfile,
  useStore,
  type BusinessMetrics,
  type DealReview,
  type FeedPost,
  type UserBusiness,
  type UserProfile,
} from "@/lib/store";
import {
  listMyBusinesses,
  listProfileBusinesses,
  type MyBusiness,
} from "@/lib/business-profiles";
import { checkProfileHandleAvailable, suggestUsername } from "@/lib/usernames";
import { JourneyIcon, JourneyRail } from "@/components/profile/journey-rail";
import { JOURNEY_STAGES, type JourneyKey } from "@/lib/uniklife";
import { useSurfaces } from "@/lib/surfaces";
import { cn } from "@/lib/utils";

/** Business edits live only on Business Profiles / workspace — not on personal profile. */
function businessEditHref(business: Pick<UserBusiness, "slug" | "id"> | MyBusiness): string {
  const slug = ("slug" in business ? business.slug : "")?.trim();
  if (slug) return `/businesses/${encodeURIComponent(slug)}/workspace?tab=edit`;
  if (business.id && /^[0-9a-f-]{36}$/i.test(business.id)) {
    return `/businesses/${encodeURIComponent(business.id)}/workspace?tab=edit`;
  }
  return "/businesses";
}

function publicBusinessHref(b: Pick<MyBusiness, "slug" | "id">): string {
  if (b.slug) return `/business/${encodeURIComponent(b.slug)}`;
  if (b.id) return `/business/${encodeURIComponent(b.id)}`;
  return "/directory";
}

/** Honest profile completion from filled fields only (no inflated base). */
function profileCompletion(profile: UserProfile, business: UserBusiness, productCount: number): number {
  let score = 0;
  if (profile.name.trim()) score += 5;
  if (profile.handle?.trim()) score += 5;
  if (profile.avatarUrl.trim()) score += 6;
  if (profile.coverUrl.trim()) score += 3;
  if (profile.role.trim()) score += 4;
  if (profile.company.trim()) score += 4;
  if (profile.city.trim()) score += 4;
  if (profile.headline.trim()) score += 5;
  if (profile.about.trim().length > 40) score += 8;
  if (profile.phone.trim()) score += 4;
  if (profile.email.trim()) score += 4;
  if (profile.website.trim()) score += 2;
  if (profile.skills.length >= 1) score += 4;
  if (profile.skills.length >= 3) score += 2;
  if (profile.certifications.length >= 1) score += 4;
  if (profile.certifications.length >= 2) score += 2;
  if (business.name.trim()) score += 5;
  if (business.logoUrl.trim()) score += 4;
  if (business.coverUrl.trim()) score += 3;
  if (business.blurb.trim().length > 20) score += 5;
  if (business.category.trim()) score += 3;
  if (business.phone?.trim() || business.email?.trim()) score += 3;
  if (typeof business.lat === "number" && typeof business.lng === "number") score += 6;
  if (business.hours) score += 4;
  if (productCount > 0) score += 5;
  if (business.gst) score += 3;
  return Math.min(100, score);
}


/* ---------------------------------------------------------------------------
   Overview
--------------------------------------------------------------------------- */

function Overview({
  profile,
  business,
  metrics,
  otherBusinesses,
  onEditProfile,
  canEdit,
}: {
  profile: UserProfile;
  business: UserBusiness;
  metrics: BusinessMetrics;
  otherBusinesses: MyBusiness[];
  onEditProfile: () => void;
  /** Owner-only controls. False for a signed-out or non-owner viewer. */
  canEdit: boolean;
}) {
  const contactRows = (
    [
      { id: "phone", icon: Phone, label: profile.phone, empty: "Add phone" },
      { id: "email", icon: Mail, label: profile.email, empty: "Add email" },
      { id: "website", icon: Globe, label: profile.website, empty: "Add website" },
    ] as const
  );

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* About — primary story block */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
          <h3 className="text-[13px] font-bold tracking-tight">About</h3>
          {canEdit && (
            <button type="button" onClick={onEditProfile} className={btn("ghost", "sm")}>
              <PenLine className="size-3.5" /> Edit
            </button>
          )}
        </div>
        <div className="px-4 py-3.5">
          {profile.about?.trim() ? (
            <p className="text-[14px] leading-relaxed whitespace-pre-wrap text-ink-2">
              {profile.about}
            </p>
          ) : (
            <p className="text-[13px] text-ink-3">
              {canEdit
                ? "Tell partners who you are and what you do — a clear about builds trust."
                : "No about yet."}
            </p>
          )}
          {profile.skills.length > 0 && (
            <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-line/60 pt-3.5">
              {profile.skills.map((s) => (
                <Chip key={s} className="bg-card-2 font-semibold text-ink-2">
                  {s}
                </Chip>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Contact — compact action grid */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
          <h3 className="text-[13px] font-bold tracking-tight">Contact</h3>
          <div className="flex gap-1">
            {canEdit && (
              <button
                type="button"
                onClick={onEditProfile}
                className={btn("ghost", "sm")}
                aria-label="Edit contact details"
              >
                <PenLine className="size-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => toast("Contact saved to your address book", "success")}
              className={btn("soft", "sm")}
            >
              <Download className="size-3.5" /> Save
            </button>
          </div>
        </div>
        <div className="grid gap-0 sm:grid-cols-3">
          {contactRows.map((r, i) => {
            const Icon = r.icon;
            const filled = !!r.label?.trim();
            return (
              <div
                key={r.id}
                className={cn(
                  "flex min-w-0 items-center gap-3 px-4 py-3.5",
                  i > 0 && "border-t border-line/60 sm:border-t-0 sm:border-l",
                )}
              >
                <span
                  className={cn(
                    "flex size-9 shrink-0 items-center justify-center rounded-xl",
                    filled ? "bg-brand/10 text-brand" : "bg-card-2 text-ink-3",
                  )}
                >
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold tracking-wide text-ink-3 uppercase">
                    {r.id}
                  </p>
                  <p
                    className={cn(
                      "truncate text-[13px] font-semibold",
                      filled ? "text-ink" : "text-ink-3",
                    )}
                  >
                    {filled ? r.label : r.empty}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* AI summary — secondary, quieter */}
      <section className="card bg-gradient-to-br from-ai/[0.045] via-card to-brand/[0.025] p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-xl bg-ai/12 text-ai">
              <Sparkles className="size-3.5" />
            </span>
            <h3 className="text-[13px] font-bold">AI profile summary</h3>
          </div>
          <button type="button" onClick={() => toast("Summary refreshed", "ai")} className={btn("ai", "sm")}>
            Regenerate
          </button>
        </div>
        <ul className="mt-3 space-y-2">
          {[
            `${profile.role || "Member"}${profile.company ? ` at ${profile.company}` : ""} — focused on verified Indian supplier networks.`,
            profile.headline || "Add a headline to sharpen your summary.",
            "Best fit for brands needing reliable partners. Open to collaborations.",
          ].map((l, i) => (
            <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-ink-2">
              <span className="mt-2 size-1 shrink-0 rounded-full bg-ai/70" />
              {l}
            </li>
          ))}
        </ul>
      </section>

      {/* Primary business */}
      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-[13px] font-bold tracking-tight">Primary business</h3>
            <p className="text-[11px] text-ink-3">Featured next to your name</p>
          </div>
          <Link href="/businesses" className={btn("primary", "sm", "shrink-0")}>
            <Building2 className="size-3.5" /> Manage
          </Link>
        </div>
        <div className="p-4">
          <div className="flex items-center gap-3">
            <Avatar
              name={business.name || "Business"}
              src={business.logoUrl}
              size={52}
              shape="squircle"
            />
            <div className="min-w-0 flex-1">
              <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-[14px] font-bold">
                <span className="truncate">{business.name || "No primary business yet"}</span>
                {business.name ? (
                  <Chip className="bg-brand/10 font-semibold text-brand">
                    <Star className="size-3 fill-brand" /> Primary
                  </Chip>
                ) : null}
                {business.gst && <Verified className="size-3.5 shrink-0" />}
              </p>
              <p className="mt-0.5 truncate text-[12px] text-ink-3">
                {business.name
                  ? [business.category, business.city].filter(Boolean).join(" · ") || "Business profile"
                  : "Set a primary on Business Profiles"}
              </p>
            </div>
          </div>
          {business.blurb ? (
            <p className="mt-3 text-[13px] leading-relaxed text-ink-2">{business.blurb}</p>
          ) : null}
          {business.name ? (
            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line/70 pt-3">
              <div className="rounded-xl bg-card-2/60 px-2.5 py-2 text-center">
                <p className="text-[15px] font-extrabold tabular-nums text-ink">
                  {metrics.productCount}
                </p>
                <p className="text-[10px] font-medium text-ink-3">Products</p>
              </div>
              <div className="rounded-xl bg-card-2/60 px-2.5 py-2 text-center">
                <p className="text-[15px] font-extrabold tabular-nums text-ink">
                  {metrics.rating != null ? metrics.rating.toFixed(1) : "—"}
                </p>
                <p className="text-[10px] font-medium text-ink-3">Rating</p>
              </div>
              <div className="rounded-xl bg-card-2/60 px-2.5 py-2 text-center">
                <p className="text-[15px] font-extrabold text-ink">
                  {business.gst ? "Yes" : "—"}
                </p>
                <p className="text-[10px] font-medium text-ink-3">GST</p>
              </div>
            </div>
          ) : null}
        </div>
      </section>

      {otherBusinesses.length > 0 && (
        <section className="card overflow-hidden">
          <div className="border-b border-line/70 px-4 py-3">
            <h3 className="text-[13px] font-bold tracking-tight">Other businesses</h3>
            <p className="text-[11px] text-ink-3">Also owned by you</p>
          </div>
          <div className="divide-y divide-line/70">
            {otherBusinesses.map((b) => (
              <Link
                key={b.id}
                href={publicBusinessHref(b)}
                className="flex items-center gap-3 px-4 py-3 transition hover:bg-card-2/50 active:bg-card-2"
              >
                <Avatar name={b.name} src={b.logoUrl || undefined} size={40} shape="squircle" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold">{b.name}</p>
                  <p className="truncate text-[11px] text-ink-3">
                    {[b.industry || b.category, b.city].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      <AchievementsRow business={business} metrics={metrics} />

      <section className="card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
          <h3 className="text-[13px] font-bold tracking-tight">Certifications</h3>
          <button type="button" onClick={onEditProfile} className={btn("ghost", "sm")}>
            <PenLine className="size-3.5" /> Edit
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5 px-4 py-3.5">
          {profile.certifications.map((c) => (
            <Chip key={c} className="bg-success/10 font-semibold text-success">
              {c}
            </Chip>
          ))}
          {profile.certifications.length === 0 && (
            <p className="text-[13px] text-ink-3">Add certifications to lift trust.</p>
          )}
        </div>
      </section>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Business tab
--------------------------------------------------------------------------- */

function BusinessTab({
  business,
  metrics,
  onAddProduct,
}: {
  business: UserBusiness;
  metrics: BusinessMetrics;
  onAddProduct: () => void;
}) {
  const manageHref = businessEditHref(business);
  /* Catalogue figures and the add button belong to switchable sections. */
  const surfaces = useSurfaces();
  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <div
          className="h-24 bg-gradient-to-r from-brand/25 via-analytics/15 to-brand/10 sm:h-28"
          style={
            business.coverUrl
              ? { backgroundImage: `url(${business.coverUrl})`, backgroundSize: "cover", backgroundPosition: "center" }
              : undefined
          }
        />
        <div className="p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <Avatar
                name={business.name || "Business"}
                src={business.logoUrl}
                size={56}
                shape="squircle"
                className="-mt-10 ring-4 ring-card"
              />
              <div className="min-w-0 pt-1">
                <h2 className="flex min-w-0 items-center gap-1.5 text-lg font-extrabold">
                  <span className="truncate">{business.name || "No business yet"}</span>
                  {business.gst && <Verified className="size-4 shrink-0" />}
                </h2>
                <p className="truncate text-xs text-ink-3">
                  {business.name
                    ? [business.category, business.city].filter(Boolean).join(" · ")
                    : "Open Business Profiles to create or edit"}
                </p>
              </div>
            </div>
            <Link href={manageHref} className={btn("primary", "sm")}>
              <Building2 className="size-3.5" /> Manage business
            </Link>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-ink-2">{business.blurb}</p>

          {/* Behaviour metrics — read-only, public to counterparties */}
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {surfaces.products ? (
              <MetricTile
                label="Catalogue"
                value={String(metrics.productCount)}
                hint="From products listed"
              />
            ) : null}
            <MetricTile
              label="Rating"
              value={metrics.rating != null ? metrics.rating.toFixed(1) : "—"}
              hint={
                metrics.reviewCount
                  ? `${metrics.reviewCount} marketplace review${metrics.reviewCount === 1 ? "" : "s"}`
                  : "No deal reviews yet"
              }
            />
            <MetricTile
              label="Avg response"
              value={metrics.responseLabel}
              hint="From message reply times"
            />
            <MetricTile
              label="Reply rate"
              value={`${metrics.responseRate}%`}
              hint={`${metrics.repliedCount} threads answered`}
            />
          </div>
          <p className="mt-2 text-[10px] leading-relaxed text-ink-3">
            These four stats are calculated from real activity (listings, deal ratings, chat
            replies). Buyers and partners see the same numbers — you cannot set them manually.
          </p>

          <dl className="mt-4 grid gap-2 border-t border-line pt-4 sm:grid-cols-2">
            <InfoRow label="Website" value={business.website} />
            <InfoRow label="Phone" value={business.phone} />
            <InfoRow label="Email" value={business.email} />
            <InfoRow label="GST" value={business.gst ? "Verified" : "Not verified"} />
            <InfoRow label="Exporter" value={business.exporter ? "Yes" : "No"} />
            <InfoRow label="City" value={business.city} />
            <InfoRow label="Years in business" value={`${business.years}`} />
          </dl>
        </div>
      </div>

      {surfaces.products ? (
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <p className="text-sm font-bold">Product catalogue</p>
          <p className="text-xs text-ink-3">
            {metrics.productCount} live listing{metrics.productCount === 1 ? "" : "s"} · ratings from
            buyer reviews
          </p>
        </div>
        {surfaces.productCreate ? (
          <button type="button" onClick={onAddProduct} className={btn("market", "sm")}>
            <Package className="size-3.5" /> Add product
          </button>
        ) : null}
      </div>
      ) : null}
    </div>
  );
}

function MetricTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-line/70 bg-card-2/40 px-3 py-2.5">
      <p className="text-[10px] font-medium text-ink-3">{label}</p>
      <p className="mt-0.5 truncate text-sm font-bold tabular-nums text-ink">{value}</p>
      <p className="mt-0.5 truncate text-[10px] text-ink-3">{hint}</p>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3 rounded-lg bg-card-2/40 px-3 py-2">
      <dt className="shrink-0 text-[11px] font-medium text-ink-3">{label}</dt>
      <dd className="min-w-0 truncate text-right text-[13px] font-semibold text-ink">{value || "—"}</dd>
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Products tab (own catalogue + edit)
--------------------------------------------------------------------------- */

function productToListing(p: Product, businessId: string): Listing {
  const realId = p.dbId || (/^[0-9a-f-]{36}$/i.test(p.id) ? p.id : "");
  const rawMedia =
    p.media?.map((m) => ({ id: m.id, url: m.url, kind: m.kind || "image" })) ??
    p.imageUrls?.map((url) => ({ id: undefined as string | undefined, url, kind: "image" })) ??
    [];
  const media = rawMedia
    .filter((m) => m.url)
    .map((m, i) => ({
      id: m.id && /^[0-9a-f-]{36}$/i.test(m.id) ? m.id : "",
      url: m.url,
      kind: m.kind || "image",
      position: i,
    }));
  const priceNum = Number(String(p.price).replace(/[^0-9.]/g, ""));
  return {
    id: realId || p.id,
    businessId: p.businessId || businessId,
    kind: "product",
    title: p.title,
    slug: p.slug || "",
    description: p.description || "",
    price: Number.isFinite(priceNum) ? priceNum : null,
    currency: "INR",
    active: true,
    createdAt: "",
    city: p.city || "",
    featured: p.featured === true,
    unit: p.unit || "",
    moq: p.moq || "",
    pricingModel: null,
    duration: "",
    deliveryMode: null,
    serviceArea: "",
    deliverables: [],
    media,
  };
}

function ProductsTab({
  businessName,
  companyName,
  onAdd,
}: {
  businessName: string;
  companyName: string;
  onAdd: () => void;
}) {
  const products = useStore((s) => s.products);
  const dealReviews = useStore((s) => s.dealReviews);
  const business = useStore((s) => s.userBusiness);
  const profile = useStore((s) => s.userProfile);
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
  const [editId, setEditId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const mine = useMemo(() => {
    const names = new Set([businessName, companyName].filter(Boolean));
    const list = products.filter(
      (p) =>
        names.has(p.seller) ||
        (!!business.id && p.businessId === business.id),
    );
    // Featured first (max 2)
    return [...list].sort((a, b) => Number(!!b.featured) - Number(!!a.featured));
  }, [products, businessName, companyName, business.id]);
  const featured = useMemo(
    () => mine.filter((p) => p.featured).slice(0, 2),
    [mine],
  );

  const editing = products.find((p) => p.id === editId) ?? null;
  const businessId =
    business.id && /^[0-9a-f-]{36}$/i.test(business.id) ? business.id : "";
  const canEditCloud = !!businessId;

  function openAdd() {
    if (canEditCloud) setCreating(true);
    else onAdd();
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold">Your catalogue</p>
          <p className="text-[11px] text-ink-3">
            {metrics.productCount} listing{metrics.productCount === 1 ? "" : "s"}
            {metrics.rating != null
              ? ` · ${metrics.rating.toFixed(1)}★ from ${metrics.reviewCount} review${metrics.reviewCount === 1 ? "" : "s"}`
              : " · no reviews yet"}
          </p>
        </div>
        <button type="button" onClick={openAdd} className={btn("market", "sm")}>
          Add product
        </button>
      </div>

      {mine.length === 0 ? (
        <div className="card p-8 text-center">
          <Package className="mx-auto size-8 text-ink-3" />
          <p className="mt-2 text-sm font-semibold">No products listed</p>
          <p className="mt-1 text-xs text-ink-3">Add a product to grow your catalogue count and collect reviews.</p>
          <button type="button" onClick={openAdd} className={btn("market", "sm", "mt-3")}>
            Add first product
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {featured.length > 0 && (
            <div className="space-y-2">
              <p className="flex items-center gap-1.5 text-[12px] font-bold text-ink-2">
                <Star className="size-3.5 fill-current text-gold" />
                Featured on your profile
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {featured.map((p) => {
                  const live = productLiveRating(p.id, dealReviews, p.rating);
                  return (
                    <div key={`feat-${p.id}`} className="relative">
                      <ProductCard
                        product={{
                          ...p,
                          rating: live.count > 0 ? live.rating : 0,
                        }}
                      />
                      <span className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-gold/95 px-2 py-0.5 text-[10px] font-bold text-ink shadow-soft">
                        <Star className="size-2.5 fill-current" /> Featured
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            {mine.map((p) => {
              const live = productLiveRating(p.id, dealReviews, p.rating);
              const display = {
                ...p,
                rating: live.count > 0 ? live.rating : 0,
                response: metrics.responseLabel === "No data yet" ? "—" : metrics.responseLabel,
              };
              return (
                <div key={p.id} className="relative">
                  <ProductCard product={display} />
                  {p.featured ? (
                    <span className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-gold/95 px-2 py-0.5 text-[10px] font-bold text-ink shadow-soft">
                      <Star className="size-2.5 fill-current" /> Featured
                    </span>
                  ) : null}
                  <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 z-[1]">
                    <p className="rounded-lg bg-card/90 px-2 py-1 text-[10px] font-medium text-ink-3 backdrop-blur-sm">
                      {live.count > 0
                        ? `${live.rating.toFixed(1)}★ · ${live.count} review${live.count === 1 ? "" : "s"}`
                        : "No reviews yet — rating appears after deals"}
                    </p>
                  </div>
                  <div className="absolute top-2.5 right-11 z-10 flex gap-1">
                    <button
                      type="button"
                      onClick={() => setEditId(p.id)}
                      className="flex size-7 items-center justify-center rounded-lg bg-black/50 text-white backdrop-blur-sm transition hover:bg-black/70"
                      aria-label="Edit product"
                      title="Edit product"
                    >
                      <PenLine className="size-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {canEditCloud && (
        <ProductModal
          open={creating || !!editing}
          onClose={() => {
            setCreating(false);
            setEditId(null);
          }}
          businessId={businessId}
          product={editing ? productToListing(editing, businessId) : null}
          onSaved={() => {
            void import("@/lib/supabase/live").then((m) => m.refetchNow());
          }}
        />
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Other tabs
--------------------------------------------------------------------------- */

function AchievementsRow({
  business,
  metrics,
}: {
  business: UserBusiness;
  metrics: BusinessMetrics;
}) {
  const items: { icon: LucideIcon; label: string; sub: string; cls: string }[] = [];
  if (business.gst) {
    items.push({
      icon: Award,
      label: "GST verified",
      sub: "Business tax identity on file",
      cls: "bg-brand/10 text-brand",
    });
  }
  if (business.exporter) {
    items.push({
      icon: Rocket,
      label: "Exporter",
      sub: "Export-ready on Unikbiz",
      cls: "bg-events/10 text-events",
    });
  }
  if (metrics.reviewCount > 0) {
    items.push({
      icon: Handshake,
      label: `${metrics.reviewCount} deal review${metrics.reviewCount === 1 ? "" : "s"}`,
      sub: metrics.rating != null ? `Avg ${metrics.rating.toFixed(1)}★ from buyers` : "From marketplace deals",
      cls: "bg-gold/10 text-gold",
    });
  }
  if (metrics.productCount > 0) {
    items.push({
      icon: Package,
      label: `${metrics.productCount} product${metrics.productCount === 1 ? "" : "s"}`,
      sub: "Live in your catalogue",
      cls: "bg-market/10 text-market",
    });
  }
  if (metrics.repliedCount > 0) {
    items.push({
      icon: MessageSquare,
      label: "Responsive seller",
      sub: `${metrics.responseRate}% reply rate · ${metrics.responseLabel}`,
      cls: "bg-community/10 text-community",
    });
  }

  if (items.length === 0) {
    return (
      <div className="card p-5 text-center">
        <Award className="mx-auto size-7 text-ink-3" />
        <p className="mt-2 text-sm font-semibold">No achievements yet</p>
        <p className="mt-1 text-xs text-ink-3">
          Verify GST, list products, reply to chats and earn deal reviews — badges appear as you do the work.
        </p>
      </div>
    );
  }

  return (
    <section className="card overflow-hidden">
      <div className="border-b border-line/70 px-4 py-3">
        <h3 className="text-[13px] font-bold tracking-tight">Achievements</h3>
        <p className="text-[11px] text-ink-3">Earned from real activity</p>
      </div>
      <div className="grid gap-0 sm:grid-cols-3 sm:divide-x sm:divide-line/70">
        {items.slice(0, 6).map((a, i) => {
          const Icon = a.icon;
          return (
            <div
              key={a.label}
              className={cn(
                "p-4",
                i > 0 && "border-t border-line/70 sm:border-t-0",
              )}
            >
              <span className={cn("flex size-9 items-center justify-center rounded-xl", a.cls)}>
                <Icon className="size-4" />
              </span>
              <p className="mt-2.5 text-[13px] font-bold">{a.label}</p>
              <p className="mt-0.5 text-[11px] leading-snug text-ink-3">{a.sub}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ProfileLearningTab() {
  const authUser = useStore((s) => s.authUser);
  const [rows, setRows] = useState<{ id: string; title: string; slug: string }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!authUser?.id) {
        setRows([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      const { fetchUserEnrollments, fetchPublishedCourses, fetchAllCoursesAdmin } = await import("@/lib/lms");
      const ids = await fetchUserEnrollments(authUser.id);
      const published = await fetchPublishedCourses();
      // Include drafts author is enrolled in if any
      const all = await fetchAllCoursesAdmin();
      const byId = new Map([...published, ...all].map((c) => [c.id, c]));
      if (cancelled) return;
      setRows(
        ids
          .map((id) => {
            const c = byId.get(id);
            return c ? { id: c.id, title: c.title, slug: c.slug } : null;
          })
          .filter(Boolean) as { id: string; title: string; slug: string }[],
      );
      setLoading(false);
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [authUser?.id]);

  if (loading) {
    return <p className="py-8 text-center text-sm text-ink-3">Loading enrollments…</p>;
  }
  if (!authUser) {
    return <p className="py-8 text-center text-sm text-ink-3">Sign in to see your courses.</p>;
  }
  if (rows.length === 0) {
    return (
      <div className="card p-8 text-center">
        <GraduationCap className="mx-auto size-8 text-ink-3" />
        <p className="mt-2 text-sm font-semibold">No courses yet</p>
        <p className="mt-1 text-xs text-ink-3">Enroll from Learning — progress shows up here.</p>
        <a href="/learning" className={btn("primary", "sm", "mt-3 inline-flex")}>
          Browse Learning
        </a>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {rows.map((c) => (
        <a
          key={c.id}
          href={`/course/${c.slug}`}
          className="card flex items-center justify-between gap-3 p-3.5 transition hover:border-brand/30"
        >
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-bold">{c.title}</span>
            <span className="text-[11px] text-ink-3">Enrolled · open course</span>
          </span>
          <Play className="size-4 shrink-0 text-learn" />
        </a>
      ))}
    </div>
  );
}

/** Profile analytics — live Supabase metrics + analyst insights. */
function AnalyticsTab() {
  return <UserAnalyticsDashboard compact />;
}

function ReviewsTab({ reviews }: { reviews: DealReview[] }) {
  if (reviews.length === 0) {
    return (
      <div className="card p-8 text-center">
        <Star className="mx-auto size-8 text-ink-3" />
        <p className="mt-2 text-sm font-semibold">No marketplace reviews yet</p>
        <p className="mt-1 text-xs text-ink-3">
          When buyers rate deals on your products, their reviews and your average rating appear
          here for everyone to see.
        </p>
      </div>
    );
  }

  const avg =
    Math.round((reviews.reduce((n, r) => n + r.rating, 0) / reviews.length) * 10) / 10;

  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center gap-4 p-4">
        <div>
          <p className="text-[11px] font-medium text-ink-3">Average rating</p>
          <p className="flex items-center gap-1.5 text-2xl font-extrabold tabular-nums">
            {avg.toFixed(1)}
            <Star className="size-5 fill-warning text-warning" />
          </p>
        </div>
        <div className="min-w-0 flex-1 text-xs text-ink-3">
          Based on {reviews.length} marketplace review{reviews.length === 1 ? "" : "s"} from
          counterparties — not self-edited.
        </div>
      </div>

      {reviews.map((r) => (
        <div key={r.id} className="card p-4">
          <div className="flex items-center gap-1">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star
                key={i}
                className={cn(
                  "size-3.5",
                  i < r.rating ? "fill-warning text-warning" : "text-line-strong",
                )}
              />
            ))}
          </div>
          <p className="mt-1.5 text-[12px] font-semibold text-ink-2">{r.productTitle}</p>
          {r.text ? (
            <p className="mt-1.5 text-sm leading-relaxed text-ink-2">“{r.text}”</p>
          ) : null}
          <p className="mt-2 text-[11px] font-semibold text-ink-3">
            {r.from} · {new Date(r.createdAt).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}
          </p>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Profile screen
--------------------------------------------------------------------------- */

export function ProfileScreen() {
  /* Select stable store slices only — derive objects with useMemo (avoids
     useSyncExternalStore infinite loops from new object identities). */
  const storePosts = useStore((s) => s.posts);
  const conn = useStore((s) => s.conn);
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);
  const products = useStore((s) => s.products);
  /* Sections an admin switched off never reach the tab row or the stat strip. */
  const surfaces = useSurfaces();
  const dealReviews = useStore((s) => s.dealReviews);
  const responseSamples = useStore((s) => s.responseSamples);
  const replyStats = useStore((s) => s.replyStats);
  const messageThreads = useStore((s) => s.convOrder.length);
  const live = useStore((s) => s.live);
  const authUser = useStore((s) => s.authUser);

  const [otherBusinesses, setOtherBusinesses] = useState<MyBusiness[]>([]);
  const [editProfileOpen, setEditProfileOpen] = useState(false);

  /**
   * /profile is my own profile, so every control here is owner-only.
   *
   * This screen previously had NO auth check at all: it renders s.userProfile,
   * which for a signed-out visitor is the empty default shell, and drew Add cover,
   * Edit, Add username, Add phone and Save over it. The route reached a guest
   * because /profile was in GUEST_ALLOWED_PATH_PREFIXES for share links —
   * /profile/<handle> needs to be public, but matchesPrefix also accepted the bare
   * path, and AuthGate treats a guest-allowed path as authed.
   *
   * The routing fix (GUEST_ALLOWED_CHILD_PREFIXES) means a guest no longer gets
   * here at all. This gate stays as well, because the screenshot proved this class
   * of mistake is easy to reintroduce, and an editing control that cannot possibly
   * work should never render.
   */
  const canEdit = !!authUser?.id;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!authUser?.id) {
        // Fallback: list mine and drop primary by store id
        const mine = await listMyBusinesses(authUser?.id);
        if (cancelled) return;
        setOtherBusinesses(mine.filter((b) => b.id !== business.id && b.name !== business.name));
        return;
      }
      const { others } = await listProfileBusinesses(authUser.id);
      if (!cancelled) setOtherBusinesses(others);
    })();
    return () => {
      cancelled = true;
    };
  }, [authUser?.id, business.id, business.name, live]);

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

  const catalogueReviews = useMemo(() => {
    const names = new Set([business.name, profile.company].filter(Boolean));
    const ids = new Set(products.filter((p) => names.has(p.seller)).map((p) => p.id));
    return dealReviews.filter((r) => ids.has(r.productId));
  }, [business.name, profile.company, products, dealReviews]);
  const mine = storePosts.filter(
    (p) =>
      (!!authUser?.id && p.authorId === authUser.id) ||
      (!!profile.name && p.author.name === profile.name) ||
      (!!authUser?.name && p.author.name === authUser.name),
  );
  /* Cloud feed only — no local mock posts */
  const allMine = mine;
  const connections = Object.values(conn).filter((v) => v === "connected").length;
  const likeTotal = allMine.reduce((n, p) => n + (p.likes || 0), 0);
  const commentTotal = allMine.reduce(
    (n, p) => n + (p.comments || 0) + (p.commentList?.length || 0),
    0,
  );
  const completionClamped = profileCompletion(profile, business, metrics.productCount);
  const trustScore = Math.min(
    99,
    40 +
      (business.gst ? 15 : 0) +
      (business.exporter ? 8 : 0) +
      Math.min(20, metrics.reviewCount * 4) +
      Math.round(metrics.responseRate * 0.15) +
      Math.min(10, metrics.productCount * 2),
  );
  const trustLevel = Math.min(5, Math.max(1, Math.ceil(trustScore / 20))) as 1 | 2 | 3 | 4 | 5;

  /**
   * The section bar.
   *
   * Own profile keeps TAB semantics rather than becoming one long scrolling
   * page: these seven panels include analytics, learning and the catalogue,
   * and stacking them would mount every one of their queries on load to
   * produce a page nobody scrolls to the bottom of. So the bar pins and the
   * identity still collapses into it — the effect the brief is built around —
   * while the panel below still swaps.
   */
  const { ref: heroRef, passed: heroPassed } = useHeroPassed();
  const [tab, setTab] = useState("overview");
  const tabsTopRef = useRef<HTMLDivElement>(null);

  /* Switching panels from halfway down a long one would otherwise leave the
     reader stranded in the middle of the new panel. Snap back to the bar. */
  function selectTab(id: string) {
    setTab(id);
    const el = tabsTopRef.current;
    if (!el) return;
    if (el.getBoundingClientRect().top < 0) {
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    }
  }

  /* Products and Learning are switchable sections, so their tabs come and go
     with the platform switch rather than always sitting in the row. */
  const PROFILE_TABS: (ProfileSection & { id: string })[] = [
    { id: "overview", label: "Overview" },
    { id: "business", label: "Business" },
    { id: "posts", label: "Posts", badge: allMine.length || undefined },
    ...(surfaces.products
      ? [{ id: "products", label: "Products", badge: metrics.productCount || undefined }]
      : []),
    { id: "reviews", label: "Reviews", badge: catalogueReviews.length || undefined },
    { id: "analytics", label: "Analytics" },
    ...(surfaces.learning ? [{ id: "learning", label: "Learning" }] : []),
  ];

  const STATS = [
    { label: "Connections", value: String(connections), icon: Users },
    { label: "Posts", value: String(allMine.length), icon: MessageSquare },
    ...(surfaces.products
      ? [{ label: "Products", value: String(metrics.productCount), icon: Package }]
      : []),
    { label: "Reviews", value: String(metrics.reviewCount), icon: Star },
  ];

  return (
    <div className="space-y-3 sm:space-y-4">
      {/* ─── Profile hero ─── */}
      <div ref={heroRef} className="card overflow-hidden">
        {/* Cover */}
        <div className="relative h-[7.5rem] sm:h-40">
          {profile.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={profile.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <div className="absolute inset-0 bg-gradient-to-br from-brand/18 via-card-2 to-ai/8" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/20 to-transparent" />
          {canEdit && (
            <PhotoSlot
              slot="profile_cover"
              url={profile.coverUrl}
              mode="overlay"
              onChange={(url) => updateUserProfile({ coverUrl: url ?? "" }, { silent: true })}
            />
          )}
        </div>

        <div className="relative px-4 pb-4 sm:px-5 sm:pb-5">
          {/* Avatar + primary actions */}
          <div className="flex items-end justify-between gap-3">
            <div className="relative -mt-11 sm:-mt-12">
              <Avatar
                name={profile.name}
                src={profile.avatarUrl}
                size={88}
                className="ring-[3px] ring-card shadow-lift"
              />
              {canEdit && (
                <PhotoSlot
                  slot="profile_avatar"
                  url={profile.avatarUrl}
                  mode="overlay"
                  onChange={(url) => updateUserProfile({ avatarUrl: url ?? "" }, { silent: true })}
                />
              )}
            </div>
            <div className="mb-0.5 flex shrink-0 flex-wrap justify-end gap-1.5 pt-2">
              <button
                type="button"
                onClick={() => toast("Profile link copied", "info")}
                className={btn("soft", "sm")}
                aria-label="Share profile"
              >
                <Share2 className="size-3.5" />
                <span className="hidden sm:inline">Share</span>
              </button>
              {canEdit && (
                <>
                  <Link href={businessEditHref(business)} className={btn("outline", "sm")}>
                    <Building2 className="size-3.5" />
                    <span className="hidden sm:inline">Businesses</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setEditProfileOpen(true)}
                    className={btn("primary", "sm")}
                  >
                    <PenLine className="size-3.5" /> Edit
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Identity */}
          <div className="mt-3 min-w-0">
            <h1 className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[1.35rem] leading-tight font-extrabold tracking-[-0.02em] sm:text-xl">
              <span className="min-w-0 break-words">{profile.name || "Your name"}</span>
              <Verified className="size-[18px] shrink-0" />
            </h1>

            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              {profile.handle ? (
                <span className="text-[13px] font-semibold text-brand">@{profile.handle}</span>
              ) : canEdit ? (
                <button
                  type="button"
                  onClick={() => setEditProfileOpen(true)}
                  className="text-[13px] font-medium text-ink-3 underline-offset-2 hover:underline"
                >
                  Add username
                </button>
              ) : null}
              <TrustScore score={trustScore} />
              <TrustBadge level={trustLevel} />
              {profile.available && (
                <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-bold text-success">
                  <CheckCircle2 className="size-3" /> Available
                </span>
              )}
            </div>

            <p className="mt-1.5 text-[13px] leading-snug text-ink-2 sm:text-sm">
              {[profile.role, profile.headline].filter(Boolean).join(" · ") ||
                (canEdit ? "Add your role and headline" : "")}
            </p>

            {business.name ? (
              <Link
                href={businessEditHref(business)}
                className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border border-line/80 bg-card-2/50 py-1 pr-2.5 pl-1.5 text-[12px] font-bold text-ink transition hover:border-brand/30 hover:bg-brand/5"
              >
                <Avatar
                  name={business.name}
                  src={business.logoUrl}
                  size={22}
                  shape="squircle"
                />
                <span className="min-w-0 truncate">{business.name}</span>
                <Chip className="!px-1.5 !py-0 bg-brand/10 text-[10px] font-semibold text-brand">
                  Primary
                </Chip>
                {business.gst && <Verified className="size-3" />}
              </Link>
            ) : null}

            {/* Meta chips */}
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {profile.city && (
                <span className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-1 text-[11px] font-medium text-ink-2">
                  <MapPin className="size-3 shrink-0 text-ink-3" /> {profile.city}
                </span>
              )}
              {business.city && business.city !== profile.city && (
                <span className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-1 text-[11px] font-medium text-ink-2">
                  <MapPin className="size-3 shrink-0 text-ink-3" /> {business.city}
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-1 text-[11px] font-medium text-ink-2">
                <Clock className="size-3 shrink-0 text-ink-3" /> {metrics.responseLabel}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-1 text-[11px] font-medium text-ink-2">
                <Star className="size-3 shrink-0 fill-warning text-warning" />
                {metrics.rating != null
                  ? `${metrics.rating.toFixed(1)} (${metrics.reviewCount})`
                  : "No ratings"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-1 text-[11px] font-medium text-ink-2">
                <Package className="size-3 shrink-0 text-ink-3" /> {metrics.productCount} products
              </span>
              {otherBusinesses.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2.5 py-1 text-[11px] font-semibold text-ink-2">
                  <Building2 className="size-3 shrink-0 text-ink-3" /> +{otherBusinesses.length} more
                </span>
              )}
              {profile.website && (
                <span className="inline-flex max-w-[12rem] items-center gap-1 rounded-full bg-brand/10 px-2.5 py-1 text-[11px] font-semibold text-brand">
                  <LinkIcon className="size-3 shrink-0" />
                  <span className="truncate">{profile.website}</span>
                </span>
              )}
            </div>
          </div>

          {/* Stats rail */}
          <div className="mt-4 grid grid-cols-4 gap-1 rounded-2xl border border-line/70 bg-card-2/40 p-1.5 sm:gap-2 sm:p-2">
            {STATS.map((s) => {
              const Icon = s.icon;
              return (
                <div
                  key={s.label}
                  className="flex min-w-0 flex-col items-center rounded-xl px-1 py-2.5 text-center sm:py-3"
                >
                  <Icon className="mb-1 size-3.5 text-ink-3 sm:hidden" aria-hidden />
                  <p className="text-[15px] font-extrabold tracking-tight tabular-nums text-ink sm:text-lg">
                    <CountUp value={s.value} />
                  </p>
                  <p className="mt-0.5 text-[10px] font-medium text-ink-3 sm:text-[11px]">
                    {s.label}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Profile strength — slim strip */}
      <div className="card flex items-center gap-3.5 p-3.5 sm:gap-4 sm:p-4">
        <ProgressRing value={completionClamped} size={56}>
          <span className="text-[12px] font-extrabold tabular-nums">{completionClamped}%</span>
        </ProgressRing>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[13px] font-bold">Profile strength</p>
            {completionClamped >= 100 ? (
              <Chip className="bg-success/10 font-semibold text-success">Complete</Chip>
            ) : canEdit ? (
              <button
                type="button"
                onClick={() => setEditProfileOpen(true)}
                className="inline-flex min-h-8 items-center rounded-lg px-2 text-[11px] font-bold text-brand hover:bg-brand/5"
              >
                Improve
              </button>
            ) : null}
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-card-2">
            <div
              className="h-full rounded-full bg-gradient-to-r from-brand to-ai transition-[width] duration-500"
              style={{ width: `${completionClamped}%` }}
            />
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {completionClamped < 100 && (
              <>
                {profile.about.length < 40 && (
                  <Chip className="bg-card-2 text-[10px] font-semibold text-ink-2">Longer about</Chip>
                )}
                {metrics.productCount === 0 && (
                  <Chip className="bg-card-2 text-[10px] font-semibold text-ink-2">List products</Chip>
                )}
                {profile.certifications.length < 2 && (
                  <Chip className="bg-card-2 text-[10px] font-semibold text-ink-2">Certifications</Chip>
                )}
              </>
            )}
            {completionClamped >= 100 && (
              <p className="text-[11px] text-ink-3">You’re fully set for discovery.</p>
            )}
          </div>
        </div>
      </div>

      <JourneyRail
        journey={profile.uniklifeJourney ?? null}
        enrolled={!!profile.uniklifeEnrolled}
        self
        onEnrol={() => setEditProfileOpen(true)}
      />

      {/* Anchor for "snap back to the bar" when a panel is swapped. */}
      <div ref={tabsTopRef} className="ub-profile-section" />

      <StickyProfileNav
        sections={PROFILE_TABS.map((t) => ({
          id: t.id,
          label: t.label,
          badge: t.badge,
        }))}
        activeId={tab}
        onSelect={selectTab}
        name={profile.name}
        avatarUrl={profile.avatarUrl}
        subtitle={profile.headline || profile.company || undefined}
        showIdentity={heroPassed}
      />

      <div key={tab} role="tabpanel" className="animate-fade mt-3.5 sm:mt-4">
        {tab === "overview" && (
          <Overview
            profile={profile}
            business={business}
            metrics={metrics}
            otherBusinesses={otherBusinesses}
            onEditProfile={() => setEditProfileOpen(true)}
            canEdit={canEdit}
          />
        )}
        {tab === "business" && (
          <BusinessTab
            business={business}
            metrics={metrics}
            onAddProduct={() => openComposer("product")}
          />
        )}
        {tab === "posts" && (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => openComposer("update")}
              className="card w-full p-3.5 text-left text-sm text-ink-3 transition hover:bg-card-2"
            >
              Share an update with your network…
            </button>
            {allMine.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
            {allMine.length === 0 && (
              <p className="py-8 text-center text-sm text-ink-3">
                No posts yet — share your first update.
              </p>
            )}
          </div>
        )}
        {tab === "products" && (
          <ProductsTab
            businessName={business.name}
            companyName={profile.company}
            onAdd={() => openComposer("product")}
          />
        )}
        {tab === "reviews" && <ReviewsTab reviews={catalogueReviews} />}
        {tab === "analytics" && <AnalyticsTab />}
        {tab === "learning" && <ProfileLearningTab />}
      </div>

      <EditProfileModal open={editProfileOpen} onClose={() => setEditProfileOpen(false)} />
    </div>
  );
}

/* ---------------------------------------------------------------------------
   Edit profile modal
--------------------------------------------------------------------------- */

function EditProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const profile = useStore((s) => s.userProfile);
  const authUser = useStore((s) => s.authUser);
  const [form, setForm] = useState(profile);
  const [skillDraft, setSkillDraft] = useState("");
  const [certDraft, setCertDraft] = useState("");
  const [handleOk, setHandleOk] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      const seed = profile.handle || suggestUsername(profile.name || authUser?.email || "user");
      setForm({ ...profile, handle: profile.handle || seed });
      setSkillDraft("");
      setCertDraft("");
      setHandleOk(true);
    }
  }, [open, profile, authUser?.email]);

  function set<K extends keyof UserProfile>(key: K, value: UserProfile[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function addTag(kind: "skills" | "certifications", raw: string) {
    const t = raw.trim();
    if (!t) return;
    setForm((f) => {
      const list = f[kind];
      if (list.some((x) => x.toLowerCase() === t.toLowerCase())) return f;
      return { ...f, [kind]: [...list, t] };
    });
    if (kind === "skills") setSkillDraft("");
    else setCertDraft("");
  }

  function removeTag(kind: "skills" | "certifications", value: string) {
    setForm((f) => ({ ...f, [kind]: f[kind].filter((x) => x !== value) }));
  }

  async function save() {
    if (!form.name.trim()) {
      toast("Name is required", "danger");
      return;
    }
    setSaving(true);
    try {
      const chk = await checkProfileHandleAvailable(form.handle, authUser?.id);
      if (!chk.available) {
        toast(chk.error || "Username not available", "danger");
        return;
      }
      // Await cloud write so username rename is committed before UI closes
      const res = await updateUserProfile({
        ...form,
        name: form.name.trim(),
        handle: chk.normalized,
        role: form.role.trim(),
        company: form.company.trim(),
        city: form.city.trim(),
        headline: form.headline.trim(),
        about: form.about.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        website: form.website.trim().replace(/^https?:\/\//, ""),
        uniklifeEnrolled: !!form.uniklifeEnrolled,
        uniklifeJourney: form.uniklifeJourney ?? null,
      });
      if (res && typeof res === "object" && "ok" in res && res.ok === false) {
        return;
      }
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit profile"
      sub="Personal details shown on your public profile"
      size="lg"
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className={btn("outline", "md", "flex-1")}>
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || !handleOk}
            className={btn("primary", "md", "flex-1 disabled:opacity-40")}
          >
            {saving ? "Saving…" : "Save profile"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <PhotoSlot
            slot="profile_avatar"
            url={form.avatarUrl}
            mode="card"
            size={80}
            onChange={(url) => {
              const next = url ?? "";
              set("avatarUrl", next);
              // Persist photo immediately so crop isn’t lost if modal is cancelled later.
              updateUserProfile({ avatarUrl: next }, { silent: true });
            }}
          />
          <PhotoSlot
            slot="profile_cover"
            url={form.coverUrl}
            mode="card"
            onChange={(url) => {
              const next = url ?? "";
              set("coverUrl", next);
              updateUserProfile({ coverUrl: next }, { silent: true });
            }}
          />
        </div>

        <Field label="Full name">
          <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <UsernameField
          kind="profile"
          value={form.handle}
          excludeId={authUser?.id}
          onChange={(h) => set("handle", h)}
          onValidityChange={setHandleOk}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Role / title">
            <input className="input" value={form.role} onChange={(e) => set("role", e.target.value)} />
          </Field>
          <Field label="Company">
            <input className="input" value={form.company} onChange={(e) => set("company", e.target.value)} />
          </Field>
        </div>
        <Field label="City">
          <input className="input" value={form.city} onChange={(e) => set("city", e.target.value)} />
        </Field>
        <Field label="Headline">
          <input
            className="input"
            value={form.headline}
            onChange={(e) => set("headline", e.target.value)}
            placeholder="One line that describes what you do"
          />
        </Field>
        <Field label="About">
          <textarea
            className="input min-h-28 resize-y"
            value={form.about}
            onChange={(e) => set("about", e.target.value)}
          />
        </Field>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Phone">
            <input className="input" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </Field>
          <Field label="Email">
            <input className="input" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
          </Field>
          <Field label="Website">
            <input className="input" value={form.website} onChange={(e) => set("website", e.target.value)} />
          </Field>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
          <div>
            <p className="text-[13px] font-semibold">Available for work</p>
            <p className="text-[11px] text-ink-3">Shown on your public profile</p>
          </div>
          <Switch
            label="Available for work"
            on={form.available}
            onToggle={() => set("available", !form.available)}
          />
        </div>

        {/* Uniklife — the toggle owns the question, the picker owns how far.
            Asking both at once would make "enrolled" unanswerable for anyone who
            has joined but not yet finished a stage. */}
        <div className="rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[13px] font-semibold">Enrolled with Uniklife</p>
              <p className="text-[11px] text-ink-3">Shows your journey on your profile</p>
            </div>
            <Switch
              label="Enrolled with Uniklife"
              on={!!form.uniklifeEnrolled}
              onToggle={() => {
                const next = !form.uniklifeEnrolled;
                set("uniklifeEnrolled", next);
                // Leaving the programme clears the stage; keeping a stale one
                // would put a badge on a profile that no longer claims it.
                if (!next) set("uniklifeJourney", null);
              }}
            />
          </div>

          {form.uniklifeEnrolled ? (
            <div className="mt-3">
              <p className="mb-1.5 text-[11px] font-semibold text-ink-3">Stage reached</p>
              <div className="flex flex-wrap gap-1.5">
                {JOURNEY_STAGES.map((stage) => {
                  const on = form.uniklifeJourney === stage.key;
                  return (
                    <button
                      key={stage.key}
                      type="button"
                      onClick={() => set("uniklifeJourney", (on ? null : stage.key) as JourneyKey | null)}
                      aria-pressed={on}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold tracking-wider transition",
                        on ? "border-transparent text-white" : "border-line hover:border-line-strong",
                      )}
                      style={on ? { backgroundColor: stage.color } : { color: stage.color }}
                    >
                      <JourneyIcon journey={stage.key} size={13} />
                      {stage.code}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-[11px] text-ink-3">
                BOSS is the first stage, VKM the last. Tap again to clear.
              </p>
            </div>
          ) : null}
        </div>

        <TagEditor
          label="Skills"
          tags={form.skills}
          draft={skillDraft}
          onDraft={setSkillDraft}
          onAdd={() => addTag("skills", skillDraft)}
          onRemove={(t) => removeTag("skills", t)}
          placeholder="e.g. Exports"
        />
        <TagEditor
          label="Certifications"
          tags={form.certifications}
          draft={certDraft}
          onDraft={setCertDraft}
          onAdd={() => addTag("certifications", certDraft)}
          onRemove={(t) => removeTag("certifications", t)}
          placeholder="e.g. ISO 9001"
        />
      </div>
    </Modal>
  );
}

function TagEditor({
  label,
  tags,
  draft,
  onDraft,
  onAdd,
  onRemove,
  placeholder,
}: {
  label: string;
  tags: string[];
  draft: string;
  onDraft: (v: string) => void;
  onAdd: () => void;
  onRemove: (t: string) => void;
  placeholder: string;
}) {
  return (
    <Field label={label}>
      <div className="flex flex-wrap gap-1.5">
        {tags.map((t) => (
          <span key={t} className="pill gap-1 bg-card-2 font-semibold text-ink-2">
            {t}
            <button
              type="button"
              onClick={() => onRemove(t)}
              className="rounded-full p-0.5 hover:bg-line"
              aria-label={`Remove ${t}`}
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          className="input flex-1"
          value={draft}
          onChange={(e) => onDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onAdd();
            }
          }}
          placeholder={placeholder}
        />
        <button type="button" onClick={onAdd} className={btn("soft", "md")}>
          Add
        </button>
      </div>
    </Field>
  );
}
