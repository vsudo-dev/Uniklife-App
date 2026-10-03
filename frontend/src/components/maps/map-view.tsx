"use client";

import "./map-bubbles.css";

import { shareUrl } from "@/lib/site";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  Clock,
  Crosshair,
  ExternalLink,
  Layers,
  MapPin,
  MessageCircle,
  MessageSquare,
  Minus,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Share2,
  X,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { TrustScore } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { isOpenNow } from "@/lib/business-hours";
import { bucketOf, categoryByKey, BUSINESS_CATEGORIES, OTHER_CATEGORY } from "@/lib/business-categories";
import {
  pinColor,
  METROS,
  distanceKm,
  kindOfCategory,
  type MapPin as Pin,
  type PinKind,
} from "@/lib/geo";
import type { Business } from "@/lib/mock";
import {
  startChatWith,
  toast,
  userBusinessAsDirectoryCard,
  useStore,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  directionsHref,
  distanceLabel,
  fetchDirectoryCard,
  fetchDirectoryIndex,
  searchDirectory,
  type DirectoryIndexRow,
} from "@/lib/directory-data";
import { telHref, whatsappHref, whatsappIntro } from "@/lib/contact-links";
import Link from "next/link";
import type { LngLatBounds, MapCommand, MapMode, OpenPlace } from "@/components/maps/map-canvas";

const MapCanvas = dynamic(() => import("@/components/maps/map-canvas").then((m) => m.MapCanvas), {
  ssr: false,
  loading: () => (
    <div className="flex h-full flex-col items-center justify-center gap-3 bg-[#E8EEF6] dark:bg-card-2">
      <div className="size-8 animate-spin rounded-full border-3 border-brand border-t-transparent" />
      <span className="text-[13px] font-semibold text-ink-3">Loading map…</span>
    </div>
  ),
});

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

const FALLBACK_ME = { lat: 20.5937, lng: 78.9629, city: "India" }; // India center

/** A usable "me" position: finite, not the 0,0 null-island default, and —
    when the browser reports it — accurate to within ~5 km. */
const MAX_ME_ACCURACY_M = 5000;
function isUsableFix(lat: unknown, lng: unknown, accuracy?: number | null): boolean {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat === 0 && lng === 0) return false;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return false;
  if (typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > MAX_ME_ACCURACY_M) return false;
  return true;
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

/** The list rail renders this many rows at a time; "Show more" adds another page. */
const LIST_PAGE = 60;

/** A place list renders this many rows at a time. */
const PLACE_PAGE = 40;

/** The default view: Andhra Pradesh and Telangana, where the members are. */
const HOME_BOUNDS: LngLatBounds = [
  [76.75, 12.6],
  [84.8, 19.95],
];

/** Bounds around a set of pins, or null when there is nothing to frame. */
function boundsOf(pins: Pin[]): LngLatBounds | null {
  if (!pins.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of pins) {
    if (p.lng < minX) minX = p.lng;
    if (p.lng > maxX) maxX = p.lng;
    if (p.lat < minY) minY = p.lat;
    if (p.lat > maxY) maxY = p.lat;
  }
  return [
    [minX, minY],
    [maxX, maxY],
  ];
}

/** A map index row in the Business shape the pins and rail read. */
function indexRowToBusiness(r: DirectoryIndexRow): Business {
  return {
    id: r.id,
    slug: r.slug,
    ownerId: r.ownerId,
    name: r.name,
    category: r.category,
    city: r.city,
    district: r.district,
    response: "—",
    years: 0,
    gst: false,
    exporter: r.exporter,
    blurb: "",
    lat: r.lat ?? 0,
    lng: r.lng ?? 0,
    logoUrl: r.logoUrl,
    verified: r.verified,
    approximate: r.approximate,
    hours: r.hours,
  };
}

function businessToPin(b: Business): Pin | null {
  if (!hasCoords(b)) return null;
  const open = isOpenNow(b.hours);
  const cat = b.category || "Business";
  return {
    id: b.id,
    name: b.name,
    lat: b.lat,
    lng: b.lng,
    kind: kindOfCategory(cat),
    category: cat,
    city: b.city || "—",
    // Only a real score; the old 75/50 stand-ins read as a rating nobody gave.
    trust: b.trustScore && b.trustScore > 0 ? b.trustScore : 0,
    verified: !!b.gst || !!b.verified,
    open: open === null ? true : open,
    slug: b.slug || b.id,
    real: true,
    logoUrl: b.logoUrl || undefined,
    approximate: !!b.approximate,
  };
}

export function MapView({
  initialCategory,
  onCategoryChange,
}: {
  initialCategory?: string | null;
  onCategoryChange?: (cat: string | null) => void;
}) {
  const router = useRouter();
  const userBusiness = useStore((s) => s.userBusiness);
  const authUser = useStore((s) => s.authUser);

  const [mode, setMode] = useState<MapMode>("standard");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /* Camera instructions for the map; `seq` makes a repeat (Reset view twice) run again. */
  const [command, setCommand] = useState<MapCommand | null>(null);
  const send = (c: DistributiveOmit<MapCommand, "seq">) =>
    setCommand((prev) => ({ ...c, seq: (prev?.seq ?? 0) + 1 }) as MapCommand);
  /** The place whose business list is open (a shared point or an unsplittable cluster). */
  const [place, setPlace] = useState<OpenPlace | null>(null);
  const [placeLimit, setPlaceLimit] = useState(PLACE_PAGE);
  /** A rail row under the pointer — its pin or bubble lights up on the map. */
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string | null>(initialCategory ?? null);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [openNowOnly, setOpenNowOnly] = useState(false);
  const [me, setMe] = useState(FALLBACK_ME);
  const [hasGps, setHasGps] = useState(false);
  const [showLayersMenu, setShowLayersMenu] = useState(false);
  const [copied, setCopied] = useState(false);
  const [listLimit, setListLimit] = useState(LIST_PAGE);

  /* Every business, small columns only (lib/directory-data.ts) — the map used
     to pin the store's 60-row slice, so imported members were never on it. */
  const [index, setIndex] = useState<DirectoryIndexRow[] | null>(null);
  const [indexError, setIndexError] = useState(false);
  const [indexAttempt, setIndexAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setIndex(null);
    setIndexError(false);
    fetchDirectoryIndex()
      .then((rows) => alive && setIndex(rows))
      .catch(() => {
        if (!alive) return;
        setIndex([]);
        setIndexError(true);
      });
    return () => {
      alive = false;
    };
  }, [indexAttempt]);

  // Sync category prop if provided
  useEffect(() => {
    if (initialCategory !== undefined) {
      setSelectedCategory(initialCategory);
    }
  }, [initialCategory]);

  function handleCategorySelect(cat: string | null) {
    setSelectedCategory(cat);
    onCategoryChange?.(cat);
    // The map frames the new results itself (the filter effect below).
  }

  // Geolocation
  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          // A 0,0 fix or a coarse (IP/cell, > ~5 km) one is not "me": it would
          // sort "nearest" against the Atlantic or a whole city away.
          if (!isUsableFix(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy)) {
            if (isUsableFix(userBusiness.lat, userBusiness.lng)) {
              setMe({
                lat: userBusiness.lat as number,
                lng: userBusiness.lng as number,
                city: userBusiness.city || "Your location",
              });
            }
            return;
          }
          setMe({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            city: "Near you",
          });
          setHasGps(true);
        },
        () => {
          if (isUsableFix(userBusiness.lat, userBusiness.lng)) {
            setMe({
              lat: userBusiness.lat as number,
              lng: userBusiness.lng as number,
              city: userBusiness.city || "Your location",
            });
          }
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 600_000 },
      );
    } else if (isUsableFix(userBusiness.lat, userBusiness.lng)) {
      setMe({
        lat: userBusiness.lat as number,
        lng: userBusiness.lng as number,
        city: userBusiness.city || "Your location",
      });
    }
  }, [userBusiness.lat, userBusiness.lng, userBusiness.city]);

  const directoryList = useMemo(() => {
    const own = userBusinessAsDirectoryCard(userBusiness, authUser?.id);
    const all = (index ?? []).map(indexRowToBusiness);
    const rest = all.filter((b) => {
      if (authUser?.id && b.ownerId === authUser.id) return false;
      if (own && b.id === own.id) return false;
      return true;
    });
    const head = all
      .filter((b) => authUser?.id && b.ownerId === authUser.id)
      .map((b) => ({ ...b, isOwn: true as const }));
    const uniqueHead = head.length ? head : own ? [own] : [];
    return [...uniqueHead, ...rest];
  }, [index, userBusiness, authUser?.id]);

  /* One lookup table instead of a `find` per pin — with thousands of pins the
     rail's per-row scan was quadratic. */
  const byId = useMemo(() => new Map(directoryList.map((b) => [b.id, b])), [directoryList]);

  // Every mapped business bucketed into one industry category — same
  // taxonomy the Directory list's tile grid uses, so a category means the
  // same thing switching between the two views.
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of directoryList) {
      if (!hasCoords(b)) continue;
      const key = bucketOf(b.category).key;
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return [...BUSINESS_CATEGORIES, OTHER_CATEGORY]
      .map((cat) => ({ cat, count: counts.get(cat.key) || 0 }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [directoryList]);
  const mappedCount = useMemo(() => directoryList.filter(hasCoords).length, [directoryList]);

  /* Server search for what the index can't see — owner name and mobile
     number (any format). Its hits are unioned with the local name / category
     / city match, debounced so typing doesn't fire a query per key. */
  const [serverHits, setServerHits] = useState<Set<string> | null>(null);
  useEffect(() => {
    const t = query.trim();
    if (t.length < 2) {
      setServerHits(null);
      return;
    }
    let alive = true;
    const timer = setTimeout(() => {
      void searchDirectory(t, 0, 200).then((res) => {
        if (alive) setServerHits(new Set(res.rows.map((b) => b.id)));
      });
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  // Filter pins based on category, search query, verified, open now
  const pins = useMemo(() => {
    const out: Pin[] = [];
    const q = query.trim().toLowerCase();
    for (const b of directoryList) {
      const p = businessToPin(b);
      if (!p) continue;
      if (selectedCategory && bucketOf(p.category).key !== selectedCategory) {
        continue;
      }
      if (verifiedOnly && !p.verified) continue;
      if (openNowOnly && (isOpenNow(b.hours) !== true)) continue;
      if (
        q &&
        !serverHits?.has(p.id) &&
        !p.name.toLowerCase().includes(q) &&
        !p.category.toLowerCase().includes(q) &&
        !p.city.toLowerCase().includes(q)
      ) {
        continue;
      }
      out.push(p);
    }
    return out;
  }, [directoryList, selectedCategory, verifiedOnly, openNowOnly, query, serverHits]);

  // A new filter starts the rail from its first page again.
  useEffect(() => setListLimit(LIST_PAGE), [pins]);

  /* When the filters or search change, fly to fit what is left — and back to
     the home view when they are all cleared. Keyed on the filters, not on
     `pins`, so the index arriving or a store refresh never moves the camera. */
  const filterKey = [selectedCategory, verifiedOnly, openNowOnly, query.trim().toLowerCase(), serverHits?.size ?? -1].join("|");
  const pinsForFitRef = useRef(pins);
  pinsForFitRef.current = pins;
  const firstFilterRef = useRef(true);
  useEffect(() => {
    if (firstFilterRef.current) {
      firstFilterRef.current = false;
      return;
    }
    const t = setTimeout(() => {
      setPlace(null);
      const filtered = !!selectedCategory || verifiedOnly || openNowOnly || !!query.trim();
      const b = filtered ? boundsOf(pinsForFitRef.current) : null;
      send(b ? { kind: "fit", bounds: b, maxZoom: 12 } : { kind: "fit", bounds: HOME_BOUNDS });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey]);

  /* The open place list, resolved against the current filters. */
  const placeRows = useMemo(() => {
    if (!place) return [];
    const visible = new Set(pins.map((p) => p.id));
    return place.ids
      .filter((id) => visible.has(id))
      .map((id) => byId.get(id))
      .filter((b): b is Business => !!b)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [place, pins, byId]);
  const placeTitle = useMemo(() => {
    const first = placeRows[0];
    if (!first) return "This place";
    const city = first.city || first.district || "This place";
    return placeRows.every((b) => (b.city || b.district) === city) ? city : `Around ${city}`;
  }, [placeRows]);

  // List of nearby businesses sorted by distance from user
  const nearbyList = useMemo(() => {
    return pins
      .map((p) => ({ pin: p, biz: byId.get(p.id), dist: distanceKm(me, p) }))
      .sort((a, b) => a.dist - b.dist);
  }, [pins, me, byId]);

  const selectedPin = useMemo(() => {
    if (!selectedId) return null;
    return pins.find((p) => p.id === selectedId) ?? null;
  }, [pins, selectedId]);

  /* The index has no blurb, phone or cover — the panel reads the full row
     for the one business that is open. */
  const [selectedFull, setSelectedFull] = useState<Business | null>(null);
  useEffect(() => {
    setSelectedFull(null);
    if (!selectedId) return;
    let alive = true;
    void fetchDirectoryCard(selectedId).then((b) => alive && setSelectedFull(b));
    return () => {
      alive = false;
    };
  }, [selectedId]);

  const selectedBiz = useMemo(() => {
    if (!selectedId) return null;
    const base = byId.get(selectedId) ?? null;
    return selectedFull && selectedFull.id === selectedId ? { ...base, ...selectedFull } : base;
  }, [byId, selectedId, selectedFull]);

  function pickPin(p: Pin, fromPlace = false) {
    setSelectedId(p.id);
    if (!fromPlace) setPlace(null);
    send({ kind: "fly", lat: p.lat, lng: p.lng, zoom: p.approximate ? 12 : 14 });
  }

  function showOnMap(p: Pin) {
    setHoverId(p.id);
    send({ kind: "fly", lat: p.lat, lng: p.lng, zoom: p.approximate ? 12 : 14 });
  }

  function runSearch() {
    const t = query.toLowerCase().trim();
    if (!t) return;
    const metro = METROS.find((m) => t.includes(m.name.toLowerCase()));
    if (metro) {
      send({ kind: "fly", lat: metro.lat, lng: metro.lng, zoom: 11 });
    } else {
      const b = boundsOf(pins);
      if (b) send({ kind: "fit", bounds: b, maxZoom: 12 });
    }
    toast(`${pins.length} business${pins.length === 1 ? "" : "es"} found`, "info");
  }

  function handleShare(slugOrId: string, name: string) {
    const url = shareUrl(`/business/${slugOrId}`);
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url);
      setCopied(true);
      toast("Business link copied to clipboard", "success");
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="relative flex flex-col overflow-hidden rounded-3xl border border-line bg-card shadow-card lg:h-[calc(100dvh-13rem)] lg:flex-row">
      {/* ─────────────────────────────────────────────────────────────
          LEFT PANEL: Google Maps Search & Place Directory Rail
      ───────────────────────────────────────────────────────────── */}
      <aside className="z-10 flex w-full flex-col border-b border-line bg-card lg:w-[410px] lg:border-r lg:border-b-0">
        {/* Top Google Maps Floating Search Bar */}
        <div className="p-3.5 pb-2">
          <div className="relative flex items-center rounded-2xl border border-line bg-bg px-3.5 py-2.5 shadow-sm transition focus-within:border-brand/50 focus-within:ring-4 focus-within:ring-brand/10">
            <Search className="size-4 shrink-0 text-ink-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && runSearch()}
              placeholder="Search businesses, category, city…"
              className="ml-2.5 min-w-0 flex-1 bg-transparent text-[13.5px] font-medium text-ink outline-none placeholder:text-ink-3"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="flex size-6 items-center justify-center rounded-full text-ink-3 hover:bg-card-2 hover:text-ink"
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={runSearch}
                className="ml-1 rounded-xl bg-brand px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-brand/90"
              >
                Find
              </button>
            )}
          </div>
        </div>

        {/* Dynamic Category Chips Carousel */}
        <div className="scroll-rail flex items-center gap-1.5 overflow-x-auto px-3.5 pb-2.5">
          <button
            type="button"
            onClick={() => handleCategorySelect(null)}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-bold transition",
              !selectedCategory
                ? "bg-brand text-white shadow-sm"
                : "border border-line bg-card text-ink-2 hover:bg-card-2 hover:text-ink",
            )}
          >
            <span>All Categories</span>
            <span className={cn("rounded-full px-1.5 py-0.2 text-[10px]", !selectedCategory ? "bg-white/20 text-white" : "bg-card-2 text-ink-3")}>
              {mappedCount.toLocaleString("en-IN")}
            </span>
          </button>
          {categoryCounts.map(({ cat, count }) => {
            const active = selectedCategory === cat.key;
            const Icon = cat.icon;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => handleCategorySelect(active ? null : cat.key)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11.5px] font-bold transition",
                  active
                    ? "text-white shadow-sm"
                    : "border border-line bg-card text-ink-2 hover:border-line-strong hover:bg-card-2 hover:text-ink",
                )}
                style={active ? { backgroundColor: cat.color } : undefined}
              >
                <Icon className="size-3" style={{ color: active ? "#fff" : cat.color }} />
                <span>{cat.label}</span>
                <span className={cn("rounded-full px-1.5 py-0.2 text-[10px]", active ? "bg-white/20 text-white" : "bg-card-2 text-ink-3")}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Quick Filter Toggles */}
        <div className="flex items-center justify-between border-y border-line/60 bg-card-2/30 px-3.5 py-2 text-[12px]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setVerifiedOnly((v) => !v)}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                verifiedOnly
                  ? "border border-success/40 bg-success/10 text-success"
                  : "text-ink-3 hover:bg-card-2 hover:text-ink",
              )}
            >
              <BadgeCheck className="size-3.5" />
              <span>GST Verified</span>
            </button>
            <button
              type="button"
              onClick={() => setOpenNowOnly((v) => !v)}
              className={cn(
                "inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition",
                openNowOnly
                  ? "border border-brand/40 bg-brand/10 text-brand"
                  : "text-ink-3 hover:bg-card-2 hover:text-ink",
              )}
            >
              <Clock className="size-3" />
              <span>Open now</span>
            </button>
          </div>
          <span className="text-[11px] font-semibold text-ink-3">
            {pins.length} place{pins.length === 1 ? "" : "s"}
          </span>
        </div>

        {/* ── Place Details View (When Pin/Business is selected) ──── */}
        {selectedPin && selectedBiz ? (
          /* On phones the preview is a bottom sheet over the map instead. */
          <div className="hidden flex-1 flex-col overflow-y-auto lg:flex">
            {/* Back button */}
            <div className="p-3">
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="inline-flex items-center gap-1.5 text-[12px] font-bold text-brand hover:underline"
              >
                <ArrowLeft className="size-3.5" /> Back to places
              </button>
            </div>

            {/* Hero Cover */}
            <div className="relative h-32 w-full shrink-0 overflow-hidden bg-gradient-to-br from-brand/20 via-card-2 to-gold/15">
              {selectedBiz.coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedBiz.coverUrl}
                  alt={selectedBiz.name}
                  className="size-full object-cover"
                />
              ) : null}
              <div className="absolute right-3 top-3">
                <span
                  className="rounded-full px-2.5 py-1 text-[11px] font-extrabold text-white shadow-sm"
                  style={{ backgroundColor: pinColor(selectedPin) }}
                >
                  {selectedPin.category}
                </span>
              </div>
            </div>

            {/* Place Header Info */}
            <div className="p-4">
              <div className="flex items-start gap-3">
                <Avatar
                  name={selectedBiz.name}
                  src={selectedBiz.logoUrl}
                  size={48}
                  shape="squircle"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <h2 className="truncate text-[16px] font-black text-ink">{selectedBiz.name}</h2>
                    {selectedPin.verified && <BadgeCheck className="size-4 shrink-0 text-success" />}
                  </div>
                  <p className="mt-0.5 text-[12px] font-medium text-ink-3">
                    {selectedBiz.city || "India"} ·{" "}
                    {distanceLabel(distanceKm(me, selectedPin), selectedPin.approximate, selectedBiz.city)}
                    {selectedPin.approximate ? "" : " away"}
                  </p>
                  {selectedPin.approximate ? (
                    <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-ink-3">
                      <MapPin className="size-3" /> Approximate location — {selectedBiz.city || selectedBiz.district || "city centre"}
                    </p>
                  ) : null}
                  <div className="mt-2 flex items-center gap-2">
                    {/* No hours on file is unknown, not "Open now". */}
                    {isOpenNow(selectedBiz.hours) !== null ? (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold",
                          selectedPin.open
                            ? "bg-success/10 text-success"
                            : "bg-danger/10 text-danger",
                        )}
                      >
                        <span className={cn("size-1.5 rounded-full", selectedPin.open ? "bg-success" : "bg-danger")} />
                        {selectedPin.open ? "Open now" : "Closed"}
                      </span>
                    ) : null}
                    {selectedBiz.trustScore && selectedBiz.trustScore > 0 ? (
                      <TrustScore score={selectedBiz.trustScore} />
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Action Buttons Bar (Google Maps style) */}
              <div className="mt-4 grid grid-cols-4 gap-2">
                <a
                  href={directionsHref({ ...selectedBiz, lat: selectedPin.lat, lng: selectedPin.lng })}
                  target="_blank"
                  rel="noreferrer"
                  className="flex flex-col items-center justify-center gap-1 rounded-xl bg-brand py-2.5 text-center text-white shadow-sm transition hover:bg-brand/90"
                >
                  <Navigation className="size-4" />
                  <span className="text-[11px] font-bold">Directions</span>
                </a>

                {selectedBiz.phone ? (
                  <a
                    href={telHref(selectedBiz.phone) ?? undefined}
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-line bg-card py-2.5 text-center text-ink transition hover:bg-card-2"
                  >
                    <Phone className="size-4 text-brand" />
                    <span className="text-[11px] font-bold">Call</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      startChatWith(selectedPin.name);
                      router.push("/messages");
                    }}
                    className="flex flex-col items-center justify-center gap-1 rounded-xl border border-line bg-card py-2.5 text-center text-ink transition hover:bg-card-2"
                  >
                    <MessageSquare className="size-4 text-brand" />
                    <span className="text-[11px] font-bold">Chat</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => router.push(`/business/${selectedPin.slug || selectedPin.id}`)}
                  className="flex flex-col items-center justify-center gap-1 rounded-xl border border-line bg-card py-2.5 text-center text-ink transition hover:bg-card-2"
                >
                  <ExternalLink className="size-4 text-ink-2" />
                  <span className="text-[11px] font-bold">Profile</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleShare(selectedPin.slug || selectedPin.id, selectedPin.name)}
                  className="flex flex-col items-center justify-center gap-1 rounded-xl border border-line bg-card py-2.5 text-center text-ink transition hover:bg-card-2"
                >
                  {copied ? <Check className="size-4 text-success" /> : <Share2 className="size-4 text-ink-2" />}
                  <span className="text-[11px] font-bold">{copied ? "Copied" : "Share"}</span>
                </button>
              </div>

              {/* Details & Blurb */}
              {selectedBiz.blurb ? (
                <div className="mt-4 rounded-2xl border border-line/70 bg-card-2/40 p-3.5">
                  <h3 className="text-[11.5px] font-bold text-ink-3 uppercase tracking-wider">About</h3>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{selectedBiz.blurb}</p>
                </div>
              ) : null}

              {/* Attributes */}
              <div className="mt-3 space-y-2 rounded-2xl border border-line/70 bg-card p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-medium text-ink-3">GST Registered</span>
                  <span className="font-bold text-ink">{selectedBiz.gst ? "Verified Active" : "Unverified"}</span>
                </div>
                {selectedBiz.exporter ? (
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-ink-3">Trade Scope</span>
                    <span className="font-bold text-brand">Exporter Verified</span>
                  </div>
                ) : null}
                {/* Coordinates only when they are real; a city-centre pin
                    would print a precise-looking point that is nowhere. */}
                {selectedPin.approximate ? (
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-ink-3">Location</span>
                    <span className="font-bold text-ink-2">Approximate — {selectedBiz.city || "city centre"}</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-ink-3">Coordinates</span>
                    <span className="font-mono text-[11px] text-ink-3">
                      {selectedPin.lat.toFixed(4)}, {selectedPin.lng.toFixed(4)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}
        {/* ── Places List ── desktop rail only. On phones the Directory tab already
            is the list; stacking it above the map pushed the map off-screen, so
            phones get the map full-height and use the place/preview sheets. */}
        {(
          <div
            className={cn(
              "hidden flex-1 divide-y divide-line/60 overflow-y-auto lg:block",
              selectedPin && selectedBiz && "lg:hidden",
            )}
          >
            {!index ? (
              <div className="p-8 text-center">
                <div className="mx-auto size-7 animate-spin rounded-full border-3 border-brand border-t-transparent" />
                <p className="mt-2 text-[12px] font-semibold text-ink-3">Loading businesses…</p>
              </div>
            ) : indexError ? (
              <div role="alert" className="p-8 text-center">
                <Building2 className="mx-auto size-9 text-ink-3" />
                <p className="mt-2 text-[14px] font-bold text-ink">Couldn’t load businesses</p>
                <p className="mt-1 text-[12px] text-ink-3">Check your connection and try again.</p>
                <button
                  type="button"
                  onClick={() => setIndexAttempt((n) => n + 1)}
                  className="mt-3 rounded-lg border border-line px-3 py-1.5 text-[12px] font-bold text-ink transition hover:bg-card-2"
                >
                  Retry
                </button>
              </div>
            ) : nearbyList.length === 0 ? (
              <div className="p-8 text-center">
                <Building2 className="mx-auto size-9 text-ink-3" />
                <p className="mt-2 text-[14px] font-bold text-ink">No businesses found</p>
                <p className="mt-1 text-[12px] text-ink-3">Try adjusting your search or category filters.</p>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory(null);
                    setQuery("");
                    setVerifiedOnly(false);
                    setOpenNowOnly(false);
                  }}
                  className="mt-3 inline-flex rounded-xl bg-card-2 px-3 py-1.5 text-[12px] font-bold text-ink hover:bg-card-3"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <>
              {nearbyList.slice(0, listLimit).map(({ pin: p, biz, dist }) => {
                const isSelected = selectedId === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => pickPin(p)}
                    onMouseEnter={() => setHoverId(p.id)}
                    onMouseLeave={() => setHoverId((h) => (h === p.id ? null : h))}
                    className={cn(
                      "group flex cursor-pointer items-start gap-3 p-3.5 transition hover:bg-card-2/60",
                      isSelected && "bg-brand/5 ring-2 ring-inset ring-brand",
                    )}
                  >
                    {/* Thumbnail / Avatar */}
                    <div className="relative size-12 shrink-0 overflow-hidden rounded-xl border border-line bg-card shadow-soft">
                      {p.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={p.logoUrl} alt={p.name} className="size-full object-cover" />
                      ) : (
                        <div
                          className="flex size-full items-center justify-center font-black text-white"
                          style={{ backgroundColor: pinColor(p) }}
                        >
                          {(p.name || "B").charAt(0).toUpperCase()}
                        </div>
                      )}
                    </div>

                    {/* Card Content */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <h4 className="truncate text-[13.5px] font-bold text-ink group-hover:text-brand">
                          {p.name}
                        </h4>
                        {p.verified && <BadgeCheck className="size-3.5 shrink-0 text-success" />}
                      </div>

                      <p className="mt-0.5 truncate text-[11.5px] font-medium text-ink-3">
                        <span className="font-semibold text-ink-2">{p.category}</span>
                        {" · "}
                        {p.city}
                      </p>

                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="font-bold text-ink-2">
                          {distanceLabel(dist, p.approximate, p.city)}
                        </span>
                        {isOpenNow(biz?.hours) !== null ? (
                          <span className={cn("font-bold", p.open ? "text-success" : "text-danger")}>
                            {p.open ? "Open now" : "Closed"}
                          </span>
                        ) : null}
                        {biz?.gst && (
                          <span className="rounded bg-success/10 px-1.5 py-0.2 font-extrabold text-success">
                            GST
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Show on map, without opening the business */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        showOnMap(p);
                      }}
                      className="self-center rounded-lg p-1.5 text-ink-3 transition hover:bg-brand/10 hover:text-brand"
                      aria-label={`Show ${p.name} on map`}
                      title="Show on map"
                    >
                      <MapPin className="size-4" />
                    </button>
                  </div>
                );
              })}
              {/* The rail renders a page at a time — thousands of rows in the
                  DOM made the panel itself the slow part of the map. */}
              {nearbyList.length > listLimit ? (
                <div className="p-3 text-center">
                  <button
                    type="button"
                    onClick={() => setListLimit((n) => n + LIST_PAGE)}
                    className="inline-flex rounded-xl bg-card-2 px-3 py-1.5 text-[12px] font-bold text-ink hover:bg-card-3"
                  >
                    Show more ({(nearbyList.length - listLimit).toLocaleString("en-IN")} left)
                  </button>
                </div>
              ) : null}
              </>
            )}
          </div>
        )}
      </aside>

      {/* ─────────────────────────────────────────────────────────────
          RIGHT PANEL: Full-Bleed Google Maps Canvas
      ───────────────────────────────────────────────────────────── */}
      {/* Phones: a fixed height and NO flex-1. As a stretched flex child the box
          had no definite height, so the canvas inside (h-full) resolved to 0px
          and MapLibre drew nothing — a grey box with no tiles or controls. */}
      <main className="relative h-[calc(100dvh-19rem)] min-h-[380px] shrink-0 overflow-hidden bg-[#E8EEF6] lg:h-full lg:min-h-0 lg:flex-1 lg:shrink">
        <MapCanvas
          pins={pins}
          mode={mode}
          command={command}
          homeBounds={HOME_BOUNDS}
          selectedId={selectedId}
          highlightId={hoverId}
          onSelect={(id) => {
            const pin = pins.find((p) => p.id === id);
            if (pin) pickPin(pin);
          }}
          onOpenPlace={(pl) => {
            setSelectedId(null);
            setPlaceLimit(PLACE_PAGE);
            setPlace(pl);
          }}
        />

        {/* ── Google Maps Floating Layer Switcher ─────────────────── */}
        <div className="absolute top-3.5 left-3.5 flex items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowLayersMenu((v) => !v)}
              className="flex items-center gap-1.5 rounded-2xl border border-line bg-card/95 px-3 py-2 text-[12px] font-bold text-ink shadow-card backdrop-blur-md transition hover:bg-card"
              aria-label="Map layers"
            >
              <Layers className="size-3.5 text-brand" />
              <span className="capitalize">{mode}</span>
            </button>

            {showLayersMenu && (
              <div className="absolute top-full left-0 mt-1.5 flex flex-col overflow-hidden rounded-2xl border border-line bg-card p-1 shadow-card backdrop-blur-md">
                {(["standard", "satellite", "dark"] as MapMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setMode(m);
                      setShowLayersMenu(false);
                    }}
                    className={cn(
                      "flex items-center gap-2 rounded-xl px-3 py-1.5 text-left text-[12px] font-bold capitalize transition",
                      mode === m ? "bg-brand text-white" : "text-ink hover:bg-card-2",
                    )}
                  >
                    <span>{m === "standard" ? "Map" : m}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Near Me Re-center FAB */}
          <button
            type="button"
            onClick={() => send({ kind: "fly", lat: me.lat, lng: me.lng, zoom: 12 })}
            className="flex items-center gap-1.5 rounded-2xl border border-line bg-card/95 px-3 py-2 text-[12px] font-bold text-ink shadow-card backdrop-blur-md transition hover:bg-card"
          >
            <Crosshair className="size-3.5 text-brand" />
            <span>Near me</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPlace(null);
              send({ kind: "fit", bounds: HOME_BOUNDS });
            }}
            className="flex items-center gap-1.5 rounded-2xl border border-line bg-card/95 px-3 py-2 text-[12px] font-bold text-ink shadow-card backdrop-blur-md transition hover:bg-card"
            aria-label="Reset view"
          >
            <RotateCcw className="size-3.5 text-brand" />
            <span className="hidden sm:inline">Reset view</span>
          </button>
        </div>

        {/* ── Zoom Controls (+ / -) ───────────────────────────────── */}
        <div className="absolute bottom-6 right-3.5 hidden flex-col overflow-hidden rounded-2xl border border-line bg-card/95 shadow-card backdrop-blur-md sm:flex">
          <button
            type="button"
            onClick={() => send({ kind: "zoom", delta: 1 })}
            className="flex size-9 items-center justify-center text-ink transition hover:bg-card-2"
            aria-label="Zoom in"
          >
            <Plus className="size-4" />
          </button>
          <div className="h-px w-full bg-line" />
          <button
            type="button"
            onClick={() => send({ kind: "zoom", delta: -1 })}
            className="flex size-9 items-center justify-center text-ink transition hover:bg-card-2"
            aria-label="Zoom out"
          >
            <Minus className="size-4" />
          </button>
        </div>

        {/* ── Place list: every business at one spot ─────────────────
            A floating panel on desktop, a bottom sheet on phones. */}
        {place ? (
          <section
            key={`${place.lat},${place.lng}`}
            className="umap-sheet absolute inset-x-0 bottom-0 z-20 flex max-h-[62%] flex-col overflow-hidden rounded-t-3xl border border-line bg-card shadow-card lg:inset-x-auto lg:bottom-auto lg:right-3.5 lg:top-3.5 lg:max-h-[calc(100%-1.75rem)] lg:w-[340px] lg:rounded-3xl"
            aria-label="Businesses at this place"
          >
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-line lg:hidden" />
            <header className="flex items-center gap-2 border-b border-line px-4 py-3">
              <MapPin className="size-4 shrink-0 text-brand" />
              <h3 className="min-w-0 flex-1 truncate text-[14px] font-black text-ink">
                {placeTitle} · {placeRows.length.toLocaleString("en-IN")} business{placeRows.length === 1 ? "" : "es"}
              </h3>
              <button
                type="button"
                onClick={() => setPlace(null)}
                className="flex size-7 items-center justify-center rounded-full text-ink-3 hover:bg-card-2 hover:text-ink"
                aria-label="Close list"
              >
                <X className="size-4" />
              </button>
            </header>
            <ul className="min-h-0 flex-1 divide-y divide-line/60 overflow-y-auto overscroll-contain">
              {placeRows.slice(0, placeLimit).map((b) => {
                const p = businessToPin(b);
                return (
                  <li key={b.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-card-2/60">
                    <button
                      type="button"
                      onClick={() => p && pickPin(p, true)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <Avatar name={b.name} src={b.logoUrl} size={36} shape="squircle" />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1">
                          <span className="truncate text-[13px] font-bold text-ink">{b.name}</span>
                          {b.verified || b.gst ? <BadgeCheck className="size-3.5 shrink-0 text-success" /> : null}
                        </span>
                        <span className="block truncate text-[11.5px] font-medium text-ink-3">{b.category || "Business"}</span>
                      </span>
                    </button>
                    <Link
                      href={`/business/${b.slug || b.id}`}
                      className="shrink-0 rounded-lg p-1.5 text-ink-3 transition hover:bg-brand/10 hover:text-brand"
                      aria-label={`Open ${b.name}`}
                    >
                      <ArrowRight className="size-4" />
                    </Link>
                  </li>
                );
              })}
              {placeRows.length === 0 ? (
                <li className="p-6 text-center text-[12px] font-semibold text-ink-3">No businesses here match the filters.</li>
              ) : null}
              {placeRows.length > placeLimit ? (
                <li className="p-3 text-center">
                  <button
                    type="button"
                    onClick={() => setPlaceLimit((n) => n + PLACE_PAGE)}
                    className="inline-flex rounded-xl bg-card-2 px-3 py-1.5 text-[12px] font-bold text-ink hover:bg-card-3"
                  >
                    Load more ({(placeRows.length - placeLimit).toLocaleString("en-IN")} left)
                  </button>
                </li>
              ) : null}
            </ul>
          </section>
        ) : null}

        {/* ── Business preview card over the map (phones and tablets;
            on desktop the rail shows the full profile) ── */}
        {selectedPin && selectedBiz ? (
          <section
            key={selectedPin.id}
            className={cn(
              "umap-sheet absolute inset-x-0 bottom-0 z-30 rounded-t-3xl border border-line bg-card p-4 shadow-card lg:hidden",
            )}
            aria-label="Business preview"
          >
            <div className="mx-auto -mt-1.5 mb-3 h-1 w-10 rounded-full bg-line" />
            <div className="flex items-start gap-3">
              <Avatar name={selectedBiz.name} src={selectedBiz.logoUrl} size={48} shape="squircle" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h3 className="truncate text-[15px] font-black text-ink">{selectedBiz.name}</h3>
                  {selectedPin.verified ? <BadgeCheck className="size-4 shrink-0 text-success" /> : null}
                </div>
                <p className="truncate text-[12px] font-semibold text-ink-2">{selectedPin.category}</p>
                <p className="truncate text-[11.5px] font-medium text-ink-3">
                  {[...new Set([selectedBiz.city, selectedBiz.district].filter(Boolean))].join(", ") || "India"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-card-2 hover:text-ink"
                aria-label="Close preview"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="mt-3 flex gap-2">
              <Link
                href={`/business/${selectedPin.slug || selectedPin.id}`}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-brand py-2.5 text-[12.5px] font-bold text-white hover:bg-brand/90"
              >
                View business <ArrowRight className="size-3.5" />
              </Link>
              {telHref(selectedBiz.phone) ? (
                <a
                  href={telHref(selectedBiz.phone) ?? undefined}
                  className="flex size-10 items-center justify-center rounded-xl border border-line text-brand hover:bg-card-2"
                  aria-label="Call"
                >
                  <Phone className="size-4" />
                </a>
              ) : null}
              {whatsappHref(selectedBiz.phone, whatsappIntro(selectedBiz.name)) ? (
                <a
                  href={whatsappHref(selectedBiz.phone, whatsappIntro(selectedBiz.name)) ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className="flex size-10 items-center justify-center rounded-xl border border-line text-success hover:bg-card-2"
                  aria-label="WhatsApp"
                >
                  <MessageCircle className="size-4" />
                </a>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* ── Bottom Map Badge ────────────────────────────────────── */}
        {!selectedId && (
          <div className="absolute bottom-2 left-3 rounded-lg bg-black/60 px-2 py-1 text-[10px] font-semibold text-white/90 backdrop-blur-sm">
            {pins.length} active business pins · Live map
          </div>
        )}
      </main>
    </div>
  );
}
