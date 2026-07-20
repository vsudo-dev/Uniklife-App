"use client";

import { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BadgeCheck,
  Crosshair,
  MapPin,
  MessageSquare,
  Navigation,
  Phone,
  Search,
  Star,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { TrustScore } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { isOpenNow } from "@/lib/business-hours";
import { KIND_META, METROS, distanceKm, type MapPin as Pin, type PinKind } from "@/lib/geo";
import type { Business } from "@/lib/mock";
import {
  startChatWith,
  toast,
  userBusinessAsDirectoryCard,
  useStore,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import Link from "next/link";

const MapCanvas = dynamic(() => import("@/components/maps/map-canvas").then((m) => m.MapCanvas), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center bg-card-2 text-sm text-ink-3">Loading map…</div>
  ),
});

type Mode = "standard" | "dark";
type Focus = { lat: number; lng: number; zoom?: number } | null;

const FALLBACK_ME = { lat: 20.5937, lng: 78.9629, city: "India" }; // India center

function kindOf(cat: string): PinKind {
  if (/logistic|freight|warehouse/i.test(cat)) return "warehouse";
  if (/packag|engineer|textile|food|manufact|apparel/i.test(cat)) return "manufacturer";
  if (/decor|retail/i.test(cat)) return "retailer";
  if (/service|consult|agency/i.test(cat)) return "service";
  return "supplier";
}

function hasCoords(b: Business): boolean {
  return (
    typeof b.lat === "number" &&
    typeof b.lng === "number" &&
    Number.isFinite(b.lat) &&
    Number.isFinite(b.lng) &&
    !(b.lat === 0 && b.lng === 0)
  );
}

function businessToPin(b: Business): Pin | null {
  if (!hasCoords(b)) return null;
  const open = isOpenNow(b.hours);
  return {
    id: b.id,
    name: b.name,
    lat: b.lat,
    lng: b.lng,
    kind: kindOf(b.category || ""),
    category: b.category || "Business",
    city: b.city || "—",
    trust: b.rating > 0 ? Math.round(b.rating * 20) : b.gst ? 70 : 50,
    rating: b.rating || 0,
    verified: !!b.gst,
    open: open === null ? true : open,
    slug: b.slug || b.id,
    real: true,
    logoUrl: b.logoUrl || undefined,
  };
}

/**
 * Directory map — pins from live store businesses only (no MAP_PINS mock).
 */
export function MapView() {
  const router = useRouter();
  const businesses = useStore((s) => s.businesses);
  const userBusiness = useStore((s) => s.userBusiness);
  const authUser = useStore((s) => s.authUser);

  const [mode, setMode] = useState<Mode>("standard");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus>(null);
  const [query, setQuery] = useState("");
  const [industry, setIndustry] = useState<string | null>(null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [openNow, setOpenNowFilter] = useState(false);
  const [me, setMe] = useState(FALLBACK_ME);

  // Prefer browser location, else own business pin, else India
  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setMe({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            city: "Near you",
          });
        },
        () => {
          if (
            typeof userBusiness.lat === "number" &&
            typeof userBusiness.lng === "number" &&
            Number.isFinite(userBusiness.lat)
          ) {
            setMe({
              lat: userBusiness.lat,
              lng: userBusiness.lng,
              city: userBusiness.city || "Your business",
            });
          }
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 600_000 },
      );
    } else if (
      typeof userBusiness.lat === "number" &&
      typeof userBusiness.lng === "number" &&
      Number.isFinite(userBusiness.lat)
    ) {
      setMe({
        lat: userBusiness.lat,
        lng: userBusiness.lng,
        city: userBusiness.city || "Your business",
      });
    }
  }, [userBusiness.lat, userBusiness.lng, userBusiness.city]);

  const directoryList = useMemo(() => {
    const own = userBusinessAsDirectoryCard(userBusiness, authUser?.id);
    const rest = businesses.filter((b) => {
      if (b.isOwn) return false;
      if (authUser?.id && b.ownerId === authUser.id) return false;
      if (own && (b.id === own.id || b.name === own.name)) return false;
      return true;
    });
    const head = businesses
      .filter((b) => b.isOwn || (authUser?.id && b.ownerId === authUser.id))
      .map((b) => ({ ...b, isOwn: true as const }));
    const uniqueHead = head.length ? head : own ? [own] : [];
    return [...uniqueHead, ...rest];
  }, [businesses, userBusiness, authUser?.id]);

  const industries = useMemo(() => {
    const set = new Set<string>();
    for (const b of directoryList) {
      if (b.category?.trim()) set.add(b.category.trim());
    }
    return [...set].sort();
  }, [directoryList]);

  const pins = useMemo(() => {
    const out: Pin[] = [];
    for (const b of directoryList) {
      const p = businessToPin(b);
      if (!p) continue;
      if (industry && !p.category.toLowerCase().includes(industry.toLowerCase())) continue;
      if (verifiedOnly && !p.verified) continue;
      if (openNow && !p.open) continue;
      const q = query.trim().toLowerCase();
      if (
        q &&
        !p.name.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q) &&
        !p.city.toLowerCase().includes(q)
      ) {
        continue;
      }
      out.push(p);
    }
    return out;
  }, [directoryList, industry, verifiedOnly, openNow, query]);

  const nearby = useMemo(
    () => [...pins].map((p) => ({ p, d: distanceKm(me, p) })).sort((a, b) => a.d - b.d),
    [pins, me],
  );

  const selected = pins.find((p) => p.id === selectedId) ?? null;
  const unmapped = directoryList.filter((b) => !hasCoords(b)).length;

  function runSearch() {
    const t = query.toLowerCase().trim();
    if (!t) return;
    const metro = METROS.find((m) => t.includes(m.name.toLowerCase()));
    if (metro) setFocus({ lat: metro.lat, lng: metro.lng, zoom: 10 });
    toast(`${pins.length} business${pins.length === 1 ? "" : "es"} on the map`, "info");
  }

  function pick(p: Pin) {
    setSelectedId(p.id);
    setFocus({ lat: p.lat, lng: p.lng, zoom: 12 });
  }

  return (
    <div className="space-y-3">
      <div className="card flex items-center gap-2 p-2">
        <Search className="ml-1.5 size-4 shrink-0 text-ink-3" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && runSearch()}
          placeholder="Search mapped businesses or a city…"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3"
        />
        <button type="button" onClick={runSearch} className={btn("primary", "sm")}>
          Search
        </button>
      </div>

      <div className="scroll-rail -mx-1 flex gap-1.5 px-1">
        <FilterChip active={!industry} onClick={() => setIndustry(null)}>
          All
        </FilterChip>
        {industries.slice(0, 12).map((i) => (
          <FilterChip key={i} active={industry === i} onClick={() => setIndustry(industry === i ? null : i)}>
            {i}
          </FilterChip>
        ))}
        <FilterChip active={verifiedOnly} onClick={() => setVerifiedOnly((v) => !v)}>
          <BadgeCheck className="size-3" /> GST verified
        </FilterChip>
        <FilterChip active={openNow} onClick={() => setOpenNowFilter((v) => !v)}>
          Open now
        </FilterChip>
      </div>

      {pins.length === 0 ? (
        <EmptyState
          title="No mapped businesses yet"
          description={
            unmapped > 0
              ? `${unmapped} listing${unmapped === 1 ? "" : "s"} have no pin. Add your location in Edit business.`
              : "Pin your shop or factory from Profile → Edit business so it appears here."
          }
          action={
            <Link href="/profile" className={btn("primary", "sm")}>
              <MapPin className="size-3.5" /> Set business location
            </Link>
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
          <div className="relative h-[56vh] overflow-hidden rounded-2xl border border-line lg:h-[calc(100dvh-18rem)]">
            <MapCanvas
              pins={pins}
              mode={mode}
              focus={focus ?? { lat: me.lat, lng: me.lng, zoom: pins.length === 1 ? 11 : 5 }}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />

            <div className="absolute top-3 left-3 flex flex-col gap-2">
              <div className="flex overflow-hidden rounded-full border border-line bg-card shadow-soft">
                {(["standard", "dark"] as Mode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={cn(
                      "px-3 py-1.5 text-[12px] font-semibold capitalize transition",
                      mode === m ? "bg-ink text-bg" : "text-ink-2 hover:text-ink",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setFocus({ lat: me.lat, lng: me.lng, zoom: 11 })}
                className="flex items-center gap-1.5 self-start rounded-full border border-line bg-card px-3 py-1.5 text-[12px] font-semibold shadow-soft transition hover:bg-card-2"
              >
                <Crosshair className="size-3.5 text-brand" /> Near me
              </button>
            </div>

            <span className="absolute bottom-1 left-2 rounded bg-card/80 px-1.5 py-0.5 text-[9px] text-ink-3 backdrop-blur-sm">
              {pins.length} pin{pins.length === 1 ? "" : "s"} · OpenStreetMap · live data
            </span>

            {selected && (
              <div className="absolute inset-x-3 bottom-3 rounded-2xl border border-line bg-card p-3.5 shadow-lift sm:right-auto sm:w-[340px]">
                <div className="flex items-start gap-3">
                  <Avatar
                    name={selected.name}
                    src={selected.logoUrl}
                    size={44}
                    shape="squircle"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="pill font-semibold"
                        style={{
                          background: `${KIND_META[selected.kind].color}1a`,
                          color: KIND_META[selected.kind].color,
                        }}
                      >
                        {KIND_META[selected.kind].label}
                      </span>
                      {selected.verified && <TrustScore score={selected.trust} />}
                    </div>
                    <p className="mt-1 truncate text-[14px] font-bold">{selected.name}</p>
                    <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-ink-3">
                      {selected.rating > 0 && (
                        <span className="inline-flex items-center gap-0.5">
                          <Star className="size-3 fill-warning text-warning" /> {selected.rating}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-0.5">
                        <MapPin className="size-3" /> {distanceKm(me, selected)} km
                      </span>
                      <span className={selected.open ? "font-semibold text-success" : "text-ink-3"}>
                        {selected.open ? "Open now" : "Closed"}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    aria-label="Close"
                    className="text-ink-3 hover:text-ink"
                  >
                    <X className="size-4" />
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      startChatWith(selected.name);
                      router.push("/messages");
                    }}
                    className={btn("soft", "sm")}
                  >
                    <MessageSquare className="size-3.5" /> Chat
                  </button>
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}`}
                    target="_blank"
                    rel="noreferrer"
                    className={btn("primary", "sm")}
                  >
                    <Navigation className="size-3.5" /> Directions
                  </a>
                  {selected.slug && (
                    <button
                      type="button"
                      onClick={() => router.push(`/business/${selected.slug}`)}
                      className={btn("ghost", "sm")}
                    >
                      View profile <ArrowRight className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          <aside className="flex flex-col gap-2 lg:h-[calc(100dvh-18rem)] lg:overflow-y-auto lg:pr-1">
            <p className="px-1 text-[11px] font-bold tracking-wide text-ink-3 uppercase">
              {nearby.length} nearby · from {me.city}
            </p>
            {nearby.map(({ p, d }) => (
              <button
                key={p.id}
                type="button"
                onClick={() => pick(p)}
                className={cn(
                  "card flex items-center gap-3 p-3 text-left transition hover:bg-card-2",
                  selectedId === p.id && "ring-2 ring-brand",
                )}
              >
                {p.logoUrl ? (
                  // Their own mark reads faster than a generic category pin.
                  <span
                    className="size-9 shrink-0 overflow-hidden rounded-xl ring-1"
                    style={{ ["--tw-ring-color" as string]: `${KIND_META[p.kind].color}33` }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.logoUrl}
                      alt=""
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  </span>
                ) : (
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-xl"
                    style={{
                      background: `${KIND_META[p.kind].color}1a`,
                      color: KIND_META[p.kind].color,
                    }}
                  >
                    <MapPin className="size-4.5" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-bold">{p.name}</span>
                    {p.verified && <BadgeCheck className="size-3.5 shrink-0 text-success" />}
                  </span>
                  <span className="block truncate text-[11px] text-ink-3">
                    {KIND_META[p.kind].label} · {p.city} · {d} km
                  </span>
                </span>
                <span className="shrink-0 text-[11px] font-bold text-ink-3">{p.open ? "Open" : "—"}</span>
              </button>
            ))}
          </aside>
        </div>
      )}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[12px] font-semibold whitespace-nowrap transition",
        active ? "bg-ink text-bg" : "bg-card-2 text-ink-2 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
