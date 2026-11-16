"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTabUrl } from "@/components/ui/tabs";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "@/components/ui/icons";
import {
  PenLine,
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  ChevronRight,
  Clock,
  Crosshair,
  Globe,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
  BookmarkFilled,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Chip, TrustScore, Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  StickyProfileNav,
  useHeroPassed,
  type ProfileSection,
} from "@/components/profile/sticky-profile-nav";
import { ProgressRing } from "@/components/ui/progress-ring";
import { StatTile } from "@/components/ui/stat-tile";
import { OpenInMapsMenu } from "@/components/maps/open-in-maps-menu";
import {
  fetchFollowState,
  toggleFollowBusiness,
} from "@/lib/business-social";
import { hasMapsDestination, type MapsDestination } from "@/lib/maps";
import { KIND_META, type MapPin as GeoPin, type PinKind } from "@/lib/geo";
import { EnquiryModal } from "@/components/actions/enquiry-modal";
import { ShareSheet } from "@/components/feed/share-sheet";
import { BusinessCatalogue } from "@/components/business/business-catalogue";
import { BusinessHoursDisplay } from "@/components/business/business-hours-display";
import {
  fetchBusinessOwner,
  type BusinessOwnerPublic,
} from "@/lib/businesses";
import { isOpenNow, openStatusChip } from "@/lib/business-hours";
import { whatsappHref, whatsappIntro } from "@/lib/contact-links";
import { formatPhone } from "@/lib/directory-data";
import type { Business } from "@/lib/mock";
import { profilePath } from "@/lib/profiles";
import {
  sendEnquiry,
  startChatWith,
  toast,
  toggleEntityBookmark,
  useStore,
} from "@/lib/store";
import { cn } from "@/lib/utils";

const MapCanvas = dynamic(
  () => import("@/components/maps/map-canvas").then((m) => m.MapCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="grid h-full place-items-center bg-card-2 text-sm text-ink-3">
        Loading map…
      </div>
    ),
  },
);

type MapMode = "standard" | "dark";

function hasBusinessCoords(b: Business): boolean {
  return (
    typeof b.lat === "number" &&
    typeof b.lng === "number" &&
    Number.isFinite(b.lat) &&
    Number.isFinite(b.lng) &&
    !(b.lat === 0 && b.lng === 0)
  );
}

function pinKindOf(cat: string): PinKind {
  if (/logistic|freight|warehouse/i.test(cat)) return "warehouse";
  if (/packag|engineer|textile|food|manufact|apparel/i.test(cat)) return "manufacturer";
  if (/decor|retail/i.test(cat)) return "retailer";
  if (/service|consult|agency/i.test(cat)) return "service";
  return "supplier";
}

function businessToMapPin(b: Business): GeoPin | null {
  if (!hasBusinessCoords(b)) return null;
  const open = isOpenNow(b.hours);
  return {
    id: b.id,
    name: b.name,
    lat: b.lat,
    lng: b.lng,
    kind: pinKindOf(b.category || ""),
    category: b.category || "Business",
    city: b.city || "—",
    /* Trust came partly from the star rating; with ratings gone it rests on
       what the platform itself verified. */
    trust:
      b.trustScore && b.trustScore > 0
        ? b.trustScore
        : b.gst
          ? 70
          : 50,
    verified: !!(b.gst || b.verified),
    open: open === null ? true : open,
    slug: b.slug || b.id,
    real: true,
    logoUrl: b.logoUrl || undefined,
  };
}

export function BusinessProfile({ business: initial }: { business: Business }) {
  const router = useRouter();
  const bookKey = `business:${initial.id}`;
  const bookmarked = useStore((s) => !!s.bookmarks[bookKey]);
  const authUser = useStore((s) => s.authUser);
  const [business, setBusiness] = useState(initial);
  const waHref = whatsappHref(
    business.phone,
    whatsappIntro(business.name, business.category || undefined),
  );
  /**
   * Real follow state.
   *
   * This was useState(false) plus a toast — it wrote nothing, so a refresh forgot
   * you had followed and the Following feed could never know. business_followers
   * has existed since migration 0032 and no code had ever touched it.
   */
  const [following, setFollowing] = useState(false);
  const [followerCount, setFollowerCount] = useState(0);
  const [followBusy, setFollowBusy] = useState(false);

  useEffect(() => {
    if (!business.id) return;
    let alive = true;
    void fetchFollowState(business.id).then((st) => {
      if (!alive) return;
      setFollowing(st.following);
      setFollowerCount(st.followerCount);
    });
    return () => {
      alive = false;
    };
  }, [business.id]);

  async function onToggleFollow() {
    if (followBusy || !business.id) return;
    setFollowBusy(true);
    const res = await toggleFollowBusiness(business.id);
    setFollowBusy(false);
    if (res.error) {
      toast(res.error, "danger");
      return;
    }
    if (res.state) {
      // Trust the server's answer rather than an optimistic flip.
      setFollowing(res.state.following);
      setFollowerCount(res.state.followerCount);
      toast(
        res.state.following
          ? `Following ${business.name} — their posts appear in your Following feed`
          : "Unfollowed",
        "info",
      );
    }
  }
  const [share, setShare] = useState(false);
  const [quote, setQuote] = useState(false);

  useEffect(() => {
    setBusiness(initial);
  }, [initial]);

  const isOwn =
    !!business.isOwn ||
    (!!authUser?.id && !!business.ownerId && business.ownerId === authUser.id);

  /* Verified signals only — the rating half of this went with 0155. */
  const trust = business.trustScore && business.trustScore > 0 ? business.trustScore : 0;
  const badges = [
    business.gst || business.verified ? "GST Verified" : "",
    business.exporter ? "Exporter" : "",
    business.years >= 10 ? "Established" : "",
    business.lat && business.lng && !business.approximate ? "Mapped" : "",
  ].filter(Boolean);

  // Coordinates when geocoded, else the text address still gets you directions —
  // a missing pin shouldn't mean zero navigation options.
  const mapsDestination: MapsDestination = {
    label: business.name,
    address: business.address || business.city || undefined,
    // An approximate (city-centre) pin is not a destination — search by name + city.
    lat: business.approximate ? null : business.lat,
    lng: business.approximate ? null : business.lng,
  };

  /* No product count: it was a tally of `products` rows, and 0151 dropped that
     table. The catalogue is its own tab and counts itself from
     `catalogue_items`, so a second number here could only ever disagree. */
  /* A stat with nothing behind it is left out, not shown as "—" or "0 yrs":
     imported listings have no tenure or response time yet, and a row of
     dashes reads as a broken page. */
  const stats = [
    { label: "In business", value: business.years > 0 ? `${business.years} yrs` : "" },
    { label: "Responds", value: business.response && business.response !== "—" ? business.response : "" },
    { label: "City", value: business.city || "" },
  ].filter((s) => s.value);

  /**
   * Message the person behind the business.
   *
   * This used to open a conversation owned by the business itself
   * (conversations.business_id), giving every manager a shared inbox. That
   * column is gone: messaging is now between people, and in groups and channels
   * — so the button reaches the owner directly, which is who answered anyway.
   */
  async function chat() {
    const ownerId = business.ownerId;
    if (!ownerId) {
      toast("This business hasn’t linked an owner yet", "info");
      return;
    }
    const { ensureDmConversation } = await import("@/lib/chat");
    const res = await ensureDmConversation(ownerId);
    if (res.error || !res.conversationId) {
      toast(res.error || "Couldn’t open the conversation", "danger");
      return;
    }
    router.push(`/messages?c=${res.conversationId}`);
  }

  function onRatingChange(avg: number, count: number) {
    setBusiness((b) => ({ ...b, rating: avg, reviews: count }));
  }

  /**
   * The section bar.
   *
   * Same treatment as the member profile: it pins under the header and the
   * business identity — logo and name — slides into it once the hero has gone.
   * Tabs keep swapping content rather than becoming one long page, because the
   * catalogue fetches its own data.
   */
  const { ref: heroRef, passed: heroPassed } = useHeroPassed();
  const [tab, setTab] = useState("overview");
  const tabsTopRef = useRef<HTMLDivElement>(null);

  /* Three tabs, because a business page answers three questions: who are you,
     what do you sell, and how do I reach you. Trust badges and reviews were
     their own tabs when this page also had to sell a supplier to a buyer —
     the marketplace did that, and it is gone. Verifications now sit inline in
     the overview where they read as context rather than a section. */
  const BUSINESS_TABS: ProfileSection[] = [
    { id: "overview", label: "Overview" },
    { id: "catalogue", label: "Catalogue" },
    { id: "contact", label: "Contact" },
  ];

  /* A business link can point at the catalogue or at contact details rather
     than always opening on the overview — which is the half of "share this
     supplier" that was missing. Ids come from the rendered tabs so the two
     cannot drift apart. */
  const writeTabUrl = useTabUrl(
    "tab",
    BUSINESS_TABS.map((t) => t.id),
    "overview",
    setTab,
  );

  /* Switching panels from halfway down a long one would leave the reader
     stranded in the middle of the new one. Snap back to the bar. */
  function selectTab(id: string) {
    setTab(id);
    writeTabUrl(id);
    const el = tabsTopRef.current;
    if (!el || el.getBoundingClientRect().top >= 0) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }

  return (
    <div className="space-y-4">
      <Link href="/directory" className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 transition hover:text-ink">
        <ArrowLeft className="size-4" /> Business Directory
      </Link>

      {/* Hero */}
      <div ref={heroRef} className="card overflow-hidden">
        <div
          className="relative h-32 bg-gradient-to-br from-brand/30 via-analytics/20 to-brand/10 sm:h-40"
          style={
            business.coverUrl
              ? {
                  backgroundImage: `url(${business.coverUrl})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }
              : undefined
          }
        />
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
                /* Straight to the page that edits this business. It used to
                   point at /profile, which is a different thing entirely — an
                   owner looking at their own business page wants to change it,
                   and had to go and find where. */
                <Link
                  href={`/businesses/${business.slug || business.id}/settings`}
                  className={btn("primary", "sm")}
                >
                  <PenLine className="size-3.5" /> Edit business page
                </Link>
              ) : (
                <>
                  {business.phone ? (
                    <a href={`tel:${business.phone.replace(/\s/g, "")}`} className={btn("primary", "sm")}>
                      <Phone className="size-3.5" /> Call
                    </a>
                  ) : null}
                  <button type="button" onClick={() => void chat()} className={btn("soft", "sm")}>
                    <MessageSquare className="size-3.5" /> Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => void onToggleFollow()}
                    disabled={followBusy}
                    aria-pressed={following}
                    className={btn(following ? "soft" : "outline", "sm")}
                  >
                    {following ? "Following" : "Follow"}
                    {followerCount > 0 ? ` · ${followerCount}` : ""}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="mt-3">
            <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xl font-extrabold tracking-tight">
              {business.name}
              {(business.gst || business.verified) && <Verified className="size-5" />}
              {trust > 0 && <TrustScore score={trust} />}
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
            {/* Was `wa.me/91${digits.slice(-10)}`, which is right for a bare
                Indian mobile and wrong for everything else: a number already
                stored as +91… became 91 + its own last ten digits, and a
                non-Indian number was silently relabelled Indian. The shared
                helper resolves the prefixes properly and returns null when the
                number cannot be trusted — no button beats a broken one. */}
            {waHref ? (
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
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
            {hasMapsDestination(mapsDestination) ? (
              <OpenInMapsMenu destination={mapsDestination} />
            ) : null}
            <button type="button" onClick={() => setShare(true)} className={btn("soft", "sm")}>
              Share
            </button>
            <button
              type="button"
              onClick={() => toggleEntityBookmark(bookKey)}
              className={btn(bookmarked ? "primary" : "soft", "sm")}
            >
              {bookmarked ? <BookmarkFilled className="size-3.5" /> : <Bookmark className="size-3.5" />}{" "}
              {bookmarked ? "Saved" : "Save"}
            </button>
          </div>

          {stats.length > 0 ? (
          <div className="mt-4 grid grid-cols-3 gap-y-3 border-t border-line pt-4 sm:grid-cols-6">
            {stats.map((s) => (
              <StatTile key={s.label} value={s.value} label={s.label} />
            ))}
          </div>
          ) : null}
        </div>
      </div>

      {/* Anchor for "snap back to the bar" when a panel is swapped. */}
      <div ref={tabsTopRef} className="ub-profile-section" />

      <StickyProfileNav
        sections={BUSINESS_TABS}
        activeId={tab}
        onSelect={selectTab}
        name={business.name}
        avatarUrl={business.logoUrl}
        subtitle={[business.category, business.city].filter(Boolean).join(" · ") || undefined}
        showIdentity={heroPassed}
      />

      <div key={tab} role="tabpanel" className="animate-fade mt-3.5 sm:mt-4">
        {tab === "overview" && (
          <Overview business={business} />
        )}
        {tab === "catalogue" && <BusinessCatalogue businessId={business.id} />}
        {tab === "certificates" &&
          (badges.length === 0 ? (
            <EmptyState
              title="No verifications yet"
              description="GST, exporter status and other trust signals appear here when this business publishes them."
            />
          ) : (
            <Certificates badges={badges} />
          ))}
        {tab === "contact" && <Contact business={business} />}
      </div>


      <EnquiryModal
        open={quote}
        onClose={() => setQuote(false)}
        title={`Request a quote — ${business.name}`}
        target={`${business.category} · ${business.city}`}
        cta="Request quote"
        onSubmit={({ quantity, message }) => {
          // Lands in the seller's workspace → Enquiries and opens a chat thread.
          /* The server-side enquiry wrote into product_enquiries, which went
             with the marketplace (0151). The thread is still opened locally so
             the member can message the business directly. */
          sendEnquiry(business.name);
        }}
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

function Overview({ business }: { business: Business }) {
  const hoursStatus = openStatusChip(business.hours);
  const trustValue =
    business.trustScore && business.trustScore > 0 ? business.trustScore : 0;

  return (
    <div className="space-y-4">
      {trustValue > 0 && (
        <div className="card border-ai/20 bg-gradient-to-br from-ai/10 via-transparent to-brand/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <ProgressRing value={trustValue} size={52} stroke={5}>
                <span className="text-[11px] font-extrabold">{trustValue}</span>
              </ProgressRing>
              <div>
                <p className="flex items-center gap-1.5 text-[13px] font-bold">
                  <Sparkles className="size-4 text-ai" /> Trust snapshot
                </p>
                <p className="text-xs text-ink-3">
                  Based on live Uniklife reviews and profile completeness — no sample data.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <SummaryCard icon={Sparkles} title="About">
            <p className="text-sm leading-relaxed text-ink-2">
              {business.blurb?.trim()
                ? business.blurb
                : "No description published yet."}
            </p>
          </SummaryCard>

          {/* Category, place and whether they are open — the things someone
              actually wants from a directory entry. Trust score, rating,
              review count and response time were scoreboard numbers for a
              marketplace deciding between suppliers; there is no marketplace
              to decide in. */}
          <SummaryCard icon={ShieldCheck} title="Details">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {[
                { label: "Category", value: business.category?.trim() || "—" },
                { label: "City", value: business.city?.trim() || "—" },
                { label: "Open status", value: hoursStatus.title },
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

      {/* The product summary cards went with the marketplace (0151). */}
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
  const authUser = useStore((s) => s.authUser);
  const [owner, setOwner] = useState<BusinessOwnerPublic | null>(null);
  const [ownerLoading, setOwnerLoading] = useState(!!business.ownerId);
  const [mapMode, setMapMode] = useState<MapMode>("standard");
  const [mapFocus, setMapFocus] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(business.id);

  // Coordinates when geocoded, else the text address still gets you directions —
  // a missing pin shouldn't mean zero navigation options.
  const mapsDestination: MapsDestination = {
    label: business.name,
    address: business.address || business.city || undefined,
    // An approximate (city-centre) pin is not a destination — search by name + city.
    lat: business.approximate ? null : business.lat,
    lng: business.approximate ? null : business.lng,
  };

  const pin = useMemo(() => businessToMapPin(business), [business]);
  const pins = useMemo(() => (pin ? [pin] : []), [pin]);
  const mapped = !!pin;
  // Primitive deps only — size must stay constant across renders (React rule).
  const pinId = pin?.id ?? null;
  const pinLat = pin?.lat ?? null;
  const pinLng = pin?.lng ?? null;
  // A city-centre pin is framed at town scale, not street scale.
  const approximate = !!business.approximate;

  useEffect(() => {
    if (
      pinId == null ||
      pinLat == null ||
      pinLng == null ||
      !Number.isFinite(pinLat) ||
      !Number.isFinite(pinLng)
    ) {
      setMapFocus(null);
      return;
    }
    setSelectedId(pinId);
    setMapFocus({ lat: pinLat, lng: pinLng, zoom: approximate ? 11 : 14 });
  }, [pinId, pinLat, pinLng, approximate]);

  useEffect(() => {
    let active = true;
    const oid = business.ownerId;
    if (!oid || !/^[0-9a-f-]{36}$/i.test(oid)) {
      setOwner(null);
      setOwnerLoading(false);
      return;
    }
    setOwnerLoading(true);
    void fetchBusinessOwner(oid).then(({ owner: o }) => {
      if (!active) return;
      setOwner(o);
      setOwnerLoading(false);
    });
    return () => {
      active = false;
    };
  }, [business.ownerId]);

  const rows: { icon: LucideIcon; label: string; href?: string }[] = [
    business.phone
      ? { icon: Phone, label: formatPhone(business.phone), href: `tel:${business.phone.replace(/\s/g, "")}` }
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

  const ownerHref = owner
    ? profilePath({
        id: owner.id,
        name: owner.name,
        handle: owner.handle,
        selfId: authUser?.id,
        selfName: authUser?.name,
      })
    : null;

  const ownerHeadline =
    owner?.headline ||
    [owner?.role, owner?.company].filter(Boolean).join(" · ") ||
    owner?.city ||
    "Business owner";

  return (
    <div className="space-y-3">
      {/* Full map — same MapLibre stack as directory Map view */}
      <div className="card overflow-hidden p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold tracking-tight">Location</h3>
            <p className="mt-0.5 truncate text-[12px] text-ink-3">
              {business.approximate
                ? `Approximate location — ${business.city || business.district || "city centre"}`
                : business.address || business.city || "Address not set"}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            {mapped ? (
              <button
                type="button"
                onClick={() =>
                  pin && setMapFocus({ lat: pin.lat, lng: pin.lng, zoom: business.approximate ? 11 : 15 })
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card-2 px-2.5 py-1.5 text-[11px] font-semibold text-ink-2 transition hover:bg-card hover:text-ink"
              >
                <Crosshair className="size-3.5 text-brand" />
                Recenter
              </button>
            ) : null}
            {hasMapsDestination(mapsDestination) ? (
              <OpenInMapsMenu destination={mapsDestination} />
            ) : null}
          </div>
        </div>

        {mapped && pin ? (
          <div className="relative h-[min(52vh,28rem)] w-full sm:h-[min(56vh,32rem)]">
            <MapCanvas
              pins={pins}
              mode={mapMode}
              focus={mapFocus ?? { lat: pin.lat, lng: pin.lng, zoom: approximate ? 11 : 14 }}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />

            {/* Same chrome language as directory map */}
            <div className="absolute top-3 left-3 flex flex-col gap-2">
              <div className="flex overflow-hidden rounded-full border border-line bg-card shadow-soft">
                {(["standard", "dark"] as MapMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMapMode(m)}
                    className={cn(
                      "px-3 py-1.5 text-[12px] font-semibold capitalize transition",
                      mapMode === m ? "bg-ink text-bg" : "text-ink-2 hover:text-ink",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            <span className="absolute bottom-2 left-2 rounded bg-card/85 px-1.5 py-0.5 text-[9px] text-ink-3 backdrop-blur-sm">
              {approximate ? "OpenStreetMap · approximate (city centre)" : "OpenStreetMap · live pin"}
            </span>

            {/* Pin card overlay — directory-style */}
            <div className="absolute inset-x-3 bottom-3 rounded-2xl border border-line bg-card/95 p-3 shadow-lift backdrop-blur-sm sm:right-auto sm:w-[min(100%,20rem)]">
              <div className="flex items-start gap-3">
                <Avatar
                  name={business.name}
                  src={business.logoUrl}
                  size={42}
                  shape="squircle"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="pill font-semibold"
                      style={{
                        background: `${KIND_META[pin.kind].color}1a`,
                        color: KIND_META[pin.kind].color,
                      }}
                    >
                      {KIND_META[pin.kind].label}
                    </span>
                    {business.trustScore && business.trustScore > 0 ? (
                      <TrustScore score={business.trustScore} />
                    ) : null}
                  </div>
                  <p className="mt-1 truncate text-[13px] font-bold tracking-tight">
                    {business.name}
                  </p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-3">
                    <span className="inline-flex items-center gap-0.5">
                      <MapPin className="size-3" />
                      {business.approximate
                        ? `Approximate — ${business.city || "city centre"}`
                        : business.address || business.city || "—"}
                    </span>
                    {/* No hours on file means unknown, not "Open now". */}
                    {isOpenNow(business.hours) !== null ? (
                      <span
                        className={
                          pin.open ? "font-semibold text-success" : "text-ink-3"
                        }
                      >
                        {pin.open ? "Open now" : "Closed"}
                      </span>
                    ) : null}
                  </p>
                </div>
              </div>
              {hasMapsDestination(mapsDestination) ? (
                <div className="mt-2.5">
                  <OpenInMapsMenu
                    destination={mapsDestination}
                    label="Get directions"
                    triggerClassName="w-full justify-center"
                  />
                </div>
              ) : null}
            </div>
          </div>
        ) : (
          <div className="flex h-52 flex-col items-center justify-center gap-2 bg-gradient-to-br from-analytics/10 via-card to-brand/10 px-6 text-center sm:h-64">
            <span className="flex size-12 items-center justify-center rounded-2xl bg-card shadow-soft">
              <MapPin className="size-5 text-analytics" />
            </span>
            <p className="text-sm font-bold tracking-tight text-ink">
              Map pin not set
            </p>
            <p className="max-w-xs text-[12px] leading-relaxed text-ink-3">
              {business.address || business.city
                ? `${business.address || business.city} — open directions below while the owner adds a precise pin.`
                : "This business has not published a map location yet."}
            </p>
            {hasMapsDestination(mapsDestination) ? (
              <OpenInMapsMenu
                destination={mapsDestination}
                label="Open in maps"
                triggerClassName="mt-1"
              />
            ) : null}
          </div>
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-5">
        <div className="space-y-3 lg:col-span-3">
          {/* Business owner — always shown on Contact */}
          <div className="card p-4">
            <div className="flex items-center gap-2">
              <User className="size-4 text-ink-3" />
              <h3 className="text-sm font-bold">Business owner</h3>
            </div>

            {ownerLoading ? (
              <div className="mt-4 flex items-center gap-2 text-[13px] text-ink-3">
                <Loader2 className="size-4 animate-spin" /> Loading owner…
              </div>
            ) : owner ? (
              <div className="mt-3">
                <Link
                  href={ownerHref || `/profile/${owner.id}`}
                  className={cn(
                    "flex items-center gap-3 rounded-xl border border-line bg-card-2/40 p-3",
                    "transition hover:border-brand/30 hover:bg-card-2",
                  )}
                >
                  <Avatar
                    name={owner.name}
                    src={owner.avatarUrl}
                    size={48}
                    shape="squircle"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-[14px] font-extrabold tracking-tight text-ink">
                      <span className="truncate">{owner.name}</span>
                      {owner.verified ? <Verified className="size-4 shrink-0" /> : null}
                      <Chip className="bg-brand/10 text-[10px] font-bold text-brand">Owner</Chip>
                    </p>
                    {owner.handle ? (
                      <p className="mt-0.5 truncate text-[12px] font-medium text-ink-3">
                        @{owner.handle}
                      </p>
                    ) : null}
                    <p className="mt-0.5 truncate text-[12.5px] text-ink-2">{ownerHeadline}</p>
                    {owner.city ? (
                      <p className="mt-1 flex items-center gap-1 text-[11px] text-ink-3">
                        <MapPin className="size-3" /> {owner.city}
                      </p>
                    ) : null}
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-ink-3" />
                </Link>
                <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
                  This listing is managed by {owner.name}
                  {owner.role ? ` (${owner.role})` : ""}. Open their profile to connect.
                </p>
              </div>
            ) : (
              <p className="mt-3 text-[13px] text-ink-3">
                Owner profile is not available for this business yet.
              </p>
            )}
          </div>

          <div className="card p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">Business contact</h3>
            </div>
            {rows.length === 0 ? (
              <p className="mt-3 text-[13px] text-ink-3">No public business contact details yet.</p>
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
        </div>

        <div className="space-y-3 lg:col-span-2">
          <BusinessHoursDisplay hours={business.hours} />
        </div>
      </div>
    </div>
  );
}
