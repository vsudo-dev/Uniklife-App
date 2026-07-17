"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  Clock,
  Download,
  FileText,
  Globe,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Navigation,
  Phone,
  Play,
  ShieldCheck,
  Sparkles,
  Star,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TrustBadge, TrustScore, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ProgressRing } from "@/components/ui/progress-ring";
import { StatTile } from "@/components/ui/stat-tile";
import { Tabs } from "@/components/ui/tabs";
import { ProductCard } from "@/components/market/market-cards";
import { EnquiryModal } from "@/components/actions/enquiry-modal";
import { ShareSheet } from "@/components/feed/share-sheet";
import { BusinessReviewsPanel } from "@/components/business/business-reviews-panel";
import { BusinessHoursDisplay } from "@/components/business/business-hours-display";
import { openStatusChip } from "@/lib/business-hours";
import type { Business, Product } from "@/lib/mock";
import {
  openViewer,
  sendEnquiry,
  startChatWith,
  toast,
  toggleEntityBookmark,
  useStore,
  type MediaItem,
} from "@/lib/store";
import { cn } from "@/lib/utils";

const TEAM = [
  { name: "Rahul Nair", role: "Founder & CEO" },
  { name: "Anita Rao", role: "Head of Sales" },
  { name: "Imran Shaikh", role: "Operations Lead" },
  { name: "Deepa Menon", role: "Quality Manager" },
];

const SERVICES = [
  { name: "Standard supply", price: "From ₹—", desc: "Catalogue orders with GST invoicing and tracked dispatch." },
  { name: "Bulk & wholesale", price: "Volume pricing", desc: "Tiered pricing for large quantities and repeat contracts." },
  { name: "Custom / OEM", price: "On quote", desc: "Made-to-spec production with samples and lab reports." },
];

export function BusinessProfile({ business: initial }: { business: Business }) {
  const router = useRouter();
  const bookKey = `business:${initial.id}`;
  const bookmarked = useStore((s) => !!s.bookmarks[bookKey]);
  const storeProducts = useStore((s) => s.products);
  const authUser = useStore((s) => s.authUser);
  const [business, setBusiness] = useState(initial);
  const [following, setFollowing] = useState(false);
  const [share, setShare] = useState(false);
  const [quote, setQuote] = useState(false);

  useEffect(() => {
    setBusiness(initial);
  }, [initial]);

  const isOwn =
    !!business.isOwn ||
    (!!authUser?.id && !!business.ownerId && business.ownerId === authUser.id);

  const trust =
    business.trustScore ||
    (business.rating > 0 ? Math.round(business.rating * 20) : business.gst ? 70 : 50);
  const catalogue = storeProducts.filter((p) => p.seller === business.name);

  const badges = [
    business.gst || business.verified ? "GST Verified" : "",
    business.exporter ? "Exporter" : "",
    business.years >= 10 ? "Established" : "",
    business.lat && business.lng ? "Mapped" : "",
    business.reviews > 0 ? `${business.reviews} Unikbiz reviews` : "",
  ].filter(Boolean);

  const stats = [
    { label: "In business", value: business.years > 0 ? `${business.years} yrs` : "—" },
    { label: "Products", value: String(catalogue.length) },
    { label: "Reviews", value: String(business.reviews || 0) },
    {
      label: "Rating",
      value: business.rating > 0 ? business.rating.toFixed(1) : "—",
    },
    { label: "Responds", value: business.response && business.response !== "—" ? business.response : "—" },
    { label: "City", value: business.city || "—" },
  ];

  function chat() {
    startChatWith(business.name);
    router.push("/messages");
  }

  function onRatingChange(avg: number, count: number) {
    setBusiness((b) => ({ ...b, rating: avg, reviews: count }));
  }

  return (
    <div className="space-y-4">
      <Link href="/directory" className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 transition hover:text-ink">
        <ArrowLeft className="size-4" /> Business Directory
      </Link>

      {/* Hero */}
      <div className="card overflow-hidden">
        <div className="h-32 bg-gradient-to-br from-brand/30 via-analytics/20 to-brand/10 sm:h-40" />
        <div className="p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <Avatar
              name={business.name}
              src={business.logoUrl}
              size={84}
              shape="squircle"
              className="-mt-14 ring-4 ring-card"
            />
            <div className="flex flex-wrap gap-2">
              {isOwn ? (
                <Link href="/profile" className={btn("primary", "sm")}>
                  Manage business
                </Link>
              ) : (
                <>
                  {business.phone ? (
                    <a href={`tel:${business.phone.replace(/\s/g, "")}`} className={btn("primary", "sm")}>
                      <Phone className="size-3.5" /> Call
                    </a>
                  ) : null}
                  <button type="button" onClick={chat} className={btn("soft", "sm")}>
                    <MessageSquare className="size-3.5" /> Chat
                  </button>
                  <button type="button" onClick={() => setQuote(true)} className={btn("market", "sm")}>
                    Get quote
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFollowing((v) => !v);
                      toast(following ? "Unfollowed" : `Following ${business.name}`, "info");
                    }}
                    className={btn(following ? "soft" : "outline", "sm")}
                  >
                    {following ? "Following" : "Follow"}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-3">
            <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xl font-extrabold tracking-tight">
              {business.name}
              {(business.gst || business.verified) && <Verified className="size-5" />}
              {business.rating > 0 && <TrustScore score={trust} />}
              {business.rating > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[12px] font-bold text-warning">
                  <Star className="size-3.5 fill-warning" />
                  {business.rating.toFixed(1)}
                  <span className="font-semibold text-ink-3">({business.reviews})</span>
                </span>
              )}
              {isOwn && (
                <Chip className="bg-brand/10 font-semibold text-brand">Your business</Chip>
              )}
            </h1>
            <p className="mt-0.5 text-sm text-ink-2">
              {business.category || "Business"} · {business.city || "—"}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-3">
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5" />{" "}
                {business.address || business.city || "Location not set"}
              </span>
              <BusinessHoursDisplay hours={business.hours} compact />
              {business.rating > 0 && (
                <span className="inline-flex items-center gap-1">
                  <Star className="size-3.5 fill-warning text-warning" /> {business.rating} ({business.reviews})
                </span>
              )}
              {business.response && business.response !== "—" && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5" /> {business.response} response
                </span>
              )}
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {badges.map((b) => (
                <Chip key={b} className="bg-success/10 font-semibold text-success">
                  <BadgeCheck className="size-3" /> {b}
                </Chip>
              ))}
            </div>
          </div>

          {/* IndiaMART / Justdial-style quick actions */}
          <div className="mt-4 flex flex-wrap gap-2">
            {business.phone ? (
              <a href={`tel:${business.phone.replace(/\s/g, "")}`} className={btn("soft", "sm")}>
                <Phone className="size-3.5" /> Call
              </a>
            ) : null}
            {business.phone ? (
              <a
                href={`https://wa.me/91${business.phone.replace(/\D/g, "").slice(-10)}`}
                target="_blank"
                rel="noreferrer"
                className={btn("soft", "sm")}
              >
                <MessageCircle className="size-3.5" /> WhatsApp
              </a>
            ) : null}
            {business.email ? (
              <a href={`mailto:${business.email}`} className={btn("soft", "sm")}>
                <Mail className="size-3.5" /> Email
              </a>
            ) : null}
            {business.website ? (
              <a
                href={
                  business.website.startsWith("http")
                    ? business.website
                    : `https://${business.website}`
                }
                target="_blank"
                rel="noreferrer"
                className={btn("soft", "sm")}
              >
                <Globe className="size-3.5" /> Website
              </a>
            ) : null}
            {business.lat && business.lng ? (
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${business.lat},${business.lng}`}
                target="_blank"
                rel="noreferrer"
                className={btn("soft", "sm")}
              >
                <Navigation className="size-3.5" /> Directions
              </a>
            ) : null}
            <button type="button" onClick={() => setShare(true)} className={btn("soft", "sm")}>
              Share
            </button>
            <button
              type="button"
              onClick={() => toggleEntityBookmark(bookKey)}
              className={btn(bookmarked ? "primary" : "soft", "sm")}
            >
              <Bookmark className={cn("size-3.5", bookmarked && "fill-current")} />{" "}
              {bookmarked ? "Saved" : "Save"}
            </button>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-y-3 border-t border-line pt-4 sm:grid-cols-6">
            {stats.map((s) => (
              <StatTile key={s.label} value={s.value} label={s.label} />
            ))}
          </div>
        </div>
      </div>

      <Tabs
        items={[
          { id: "overview", label: "Overview", content: <Overview business={business} catalogue={catalogue} /> },
          {
            id: "products",
            label: "Products",
            badge: catalogue.length,
            content:
              catalogue.length === 0 ? (
                <EmptyState title="Catalogue coming soon" description={`${business.name} hasn't listed products yet — send an enquiry to get a quote.`} />
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-bold">Catalogue</p>
                    <button onClick={() => toast("Catalogue PDF downloaded", "success")} className={btn("soft", "sm")}>
                      <Download className="size-3.5" /> Download catalogue
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {catalogue.map((p) => (
                      <ProductCard key={p.id} product={p} />
                    ))}
                  </div>
                </div>
              ),
          },
          { id: "services", label: "Services", content: <Services /> },
          { id: "gallery", label: "Gallery", content: <Gallery business={business} /> },
          {
            id: "reviews",
            label: "Reviews",
            badge: business.reviews || undefined,
            content: (
              <BusinessReviewsPanel
                businessId={business.id}
                businessName={business.name}
                isOwn={isOwn}
                seedAverage={business.rating}
                seedCount={business.reviews}
                onStatsChange={onRatingChange}
              />
            ),
          },
          { id: "team", label: "Team", content: <Team /> },
          { id: "certificates", label: "Certificates", content: <Certificates badges={badges} /> },
          { id: "contact", label: "Contact", content: <Contact business={business} /> },
        ]}
      />

      <EnquiryModal
        open={quote}
        onClose={() => setQuote(false)}
        title={`Request a quote — ${business.name}`}
        target={`${business.category} · ${business.city}`}
        cta="Request quote"
        onSubmit={() => sendEnquiry(business.name)}
      />
      <ShareSheet open={share} onClose={() => setShare(false)} title={business.name} seed={business.id} />
    </div>
  );
}

/* ------------------------------- tab bodies ------------------------------- */

function SummaryCard({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: React.ReactNode }) {
  return (
    <div className="card p-4">
      <div className="flex items-center gap-2">
        <Icon className="size-4 text-ink-3" />
        <h3 className="text-sm font-bold">{title}</h3>
      </div>
      <div className="mt-2.5">{children}</div>
    </div>
  );
}

function Overview({ business, catalogue }: { business: Business; catalogue: Product[] }) {
  const hoursStatus = openStatusChip(business.hours);
  return (
    <div className="space-y-4">
      {/* AI Business Center */}
      <div className="card border-ai/20 bg-gradient-to-br from-ai/10 via-transparent to-brand/10 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ProgressRing value={Math.round(business.rating * 20)} size={52} stroke={5}>
              <span className="text-[11px] font-extrabold">{Math.round(business.rating * 20)}</span>
            </ProgressRing>
            <div>
              <p className="flex items-center gap-1.5 text-[13px] font-bold">
                <Sparkles className="size-4 text-ai" /> AI Business Center
              </p>
              <p className="text-xs text-ink-3">Business health, SWOT and growth opportunities.</p>
            </div>
          </div>
          <button onClick={() => toast("Unik AI is analysing this business…", "ai")} className={btn("ai", "sm")}>
            Generate insights
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <SummaryCard icon={Sparkles} title="About">
            <p className="text-sm leading-relaxed text-ink-2">
              {business.blurb || "No description published yet."}
            </p>
          </SummaryCard>

          <SummaryCard icon={ShieldCheck} title="Trust Center">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                { label: "Trust score", value: `${Math.round(business.rating * 20)}` },
                { label: "Years active", value: `${business.years}` },
                { label: "Rating", value: business.rating ? `${business.rating}★` : "—" },
                { label: "Reviews", value: `${business.reviews || 0}` },
                { label: "Open status", value: hoursStatus.title },
                { label: "Responds", value: business.response || "—" },
              ].map((s) => (
                <StatTile key={s.label} value={s.value} label={s.label} boxed />
              ))}
            </div>
          </SummaryCard>
        </div>

        <div className="lg:col-span-2">
          <BusinessHoursDisplay hours={business.hours} />
        </div>
      </div>

      {catalogue.length > 0 && (
        <SummaryCard icon={Star} title="Featured products">
          <div className="grid gap-3 sm:grid-cols-2">
            {catalogue.slice(0, 2).map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </SummaryCard>
      )}

      <SummaryCard icon={MessageSquare} title="What customers say">
        <p className="text-sm leading-relaxed text-ink-2">
          “Reliable quality, quick to respond, and paperwork always in order.”
        </p>
        <p className="mt-1.5 text-[11px] font-semibold text-ink-3">Verified customer · {business.city}</p>
      </SummaryCard>
    </div>
  );
}

function Gallery({ business }: { business: Business }) {
  const items: MediaItem[] = [
    { id: `${business.id}-g0`, kind: "image", label: "Factory floor", grad: "from-sky-500/25 to-indigo-500/25" },
    { id: `${business.id}-g1`, kind: "image", label: "Office & team", grad: "from-emerald-500/25 to-teal-500/25" },
    { id: `${business.id}-g2`, kind: "image", label: "Product line", grad: "from-amber-500/25 to-orange-600/25" },
    { id: `${business.id}-g3`, kind: "video", label: "Factory tour", grad: "from-violet-500/25 to-fuchsia-500/25" },
    { id: `${business.id}-g4`, kind: "image", label: "Awards & recognition", grad: "from-pink-500/25 to-rose-500/25" },
    { id: `${business.id}-g5`, kind: "doc", label: "Company profile (PDF)", grad: "from-cyan-500/25 to-blue-500/25" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map((m, i) => (
        <button
          key={m.id}
          onClick={() => openViewer(items, i)}
          aria-label={m.label}
          className={cn("relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br transition hover:opacity-90", m.grad)}
        >
          {m.kind === "video" && (
            <span className="flex size-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm">
              <Play className="size-4 fill-current" />
            </span>
          )}
          {m.kind === "doc" && <FileText className="size-6 text-ink-2" />}
          <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/55 to-transparent p-2 text-left text-[11px] font-semibold text-white">
            {m.label}
          </span>
        </button>
      ))}
    </div>
  );
}

function Services() {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {SERVICES.map((s) => (
        <div key={s.name} className="card p-4">
          <h3 className="text-sm font-bold">{s.name}</h3>
          <p className="mt-0.5 text-sm font-extrabold text-market">{s.price}</p>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-3">{s.desc}</p>
          <button className={btn("outline", "sm", "mt-3 w-full")}>Request quote</button>
        </div>
      ))}
    </div>
  );
}

function Team() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {TEAM.map((m) => (
        <div key={m.name} className="card flex items-center gap-3 p-4">
          <Avatar name={m.name} size={44} />
          <div className="min-w-0">
            <p className="text-sm font-bold">{m.name}</p>
            <p className="text-xs text-ink-3">{m.role}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function Certificates({ badges }: { badges: string[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {badges.map((b) => (
        <div key={b} className="card flex flex-col items-center gap-2 p-4 text-center">
          <span className="flex size-10 items-center justify-center rounded-xl bg-success/10 text-success">
            <BadgeCheck className="size-5" />
          </span>
          <p className="text-[13px] font-bold">{b}</p>
          <p className="text-[11px] text-ink-3">Verified</p>
        </div>
      ))}
    </div>
  );
}

function Contact({ business }: { business: Business }) {
  const rows: { icon: LucideIcon; label: string; href?: string }[] = [
    business.phone
      ? { icon: Phone, label: business.phone, href: `tel:${business.phone.replace(/\s/g, "")}` }
      : null,
    business.email
      ? { icon: Mail, label: business.email, href: `mailto:${business.email}` }
      : null,
    business.website
      ? {
          icon: Globe,
          label: business.website.replace(/^https?:\/\//, ""),
          href: business.website.startsWith("http")
            ? business.website
            : `https://${business.website}`,
        }
      : null,
    {
      icon: MapPin,
      label: business.address || `${business.city || "India"}`,
    },
  ].filter(Boolean) as { icon: LucideIcon; label: string; href?: string }[];

  return (
    <div className="grid gap-3 lg:grid-cols-5">
      <div className="card p-4 lg:col-span-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold">Contact center</h3>
        </div>
        {rows.length === 0 ? (
          <p className="mt-3 text-[13px] text-ink-3">No public contact details yet.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {rows.map((r) => {
              const Icon = r.icon;
              const inner = (
                <>
                  <span className="flex size-8 items-center justify-center rounded-lg bg-card-2 text-ink-2">
                    <Icon className="size-4" />
                  </span>
                  <span className="truncate">{r.label}</span>
                </>
              );
              return r.href ? (
                <a
                  key={r.label}
                  href={r.href}
                  target={r.href.startsWith("http") ? "_blank" : undefined}
                  rel="noreferrer"
                  className="flex items-center gap-2.5 text-[13px] font-medium hover:text-brand"
                >
                  {inner}
                </a>
              ) : (
                <div key={r.label} className="flex items-center gap-2.5 text-[13px]">
                  {inner}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="space-y-3 lg:col-span-2">
        <BusinessHoursDisplay hours={business.hours} />
        <div className="card flex h-40 flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-analytics/10 to-brand/10">
          <MapPin className="size-5 text-analytics" />
          <p className="text-xs font-semibold text-ink-2">
            {business.address || business.city || "Location"}
          </p>
          {business.lat && business.lng ? (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${business.lat},${business.lng}`}
              target="_blank"
              rel="noreferrer"
              className={btn("soft", "sm", "mt-1")}
            >
              <Navigation className="size-3.5" /> Directions
            </a>
          ) : (
            <p className="text-[11px] text-ink-3">Map pin not set</p>
          )}
        </div>
      </div>
    </div>
  );
}
