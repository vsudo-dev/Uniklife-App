"use client";

import { useEffect, useMemo, useState } from "react";
import { Gem, LayoutGrid, Map, Search, Star } from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { BusinessCard } from "@/components/market/market-cards";
import { MapView } from "@/components/maps/map-view";
import { RecommendView } from "@/components/recommend/recommend-screen";
import { btn } from "@/components/ui/button";
import Link from "next/link";
import {
  userBusinessAsDirectoryCard,
  useStore,
  type UserBusiness,
} from "@/lib/store";
import type { Business } from "@/lib/mock";
import { cn } from "@/lib/utils";

const FILTERS = ["All", "Verified", "Top rated", "With reviews", "Exporters", "Mapped"];

type View = "list" | "map" | "foryou";

const SUBTITLE: Record<View, string> = {
  list: "Real businesses on Unikbiz — yours always appears first.",
  map: "Live pins from the directory — suppliers, buyers and partners near you.",
  foryou: "AI recommendations that grow your business — with reasons you can see.",
};

/** Merge store list + own business; own always first. Real data only (no mock seeds). */
function buildDirectoryList(
  businesses: Business[],
  userBusiness: UserBusiness,
  authId?: string | null,
): Business[] {
  const own = userBusinessAsDirectoryCard(userBusiness, authId);
  const rest = businesses.filter((b) => {
    if (b.isOwn) return false;
    if (authId && b.ownerId === authId) return false;
    if (own && (b.id === own.id || b.name === own.name)) return false;
    if (own?.slug && b.slug === own.slug) return false;
    return true;
  });
  // Prefer already-marked own from live fetch, then synthetic own card
  const liveOwn = businesses.filter((b) => b.isOwn || (authId && b.ownerId === authId));
  const head = liveOwn.length
    ? liveOwn.map((b) => ({ ...b, isOwn: true as const }))
    : own
      ? [own]
      : [];
  // Dedupe head by id
  const seen = new Set<string>();
  const uniqueHead: Business[] = [];
  for (const b of head) {
    const k = b.id || b.name;
    if (seen.has(k)) continue;
    seen.add(k);
    uniqueHead.push(b);
  }
  return [...uniqueHead, ...rest.filter((b) => !seen.has(b.id || b.name))];
}

export function DirectoryScreen() {
  const [view, setView] = useState<View>("list");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");

  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("view");
    if (v === "map" || v === "foryou") setView(v);
  }, []);

  function changeView(v: View) {
    setView(v);
    window.history.replaceState(null, "", v === "list" ? "/directory" : `/directory?view=${v}`);
  }

  const businesses = useStore((s) => s.businesses);
  const userBusiness = useStore((s) => s.userBusiness);
  const authUser = useStore((s) => s.authUser);
  const live = useStore((s) => s.live);

  const directory = useMemo(
    () => buildDirectoryList(businesses, userBusiness, authUser?.id),
    [businesses, userBusiness, authUser?.id],
  );

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => {
    const filtered = directory.filter((b) => {
      const matchesQuery =
        !q ||
        b.name.toLowerCase().includes(q) ||
        (b.category || "").toLowerCase().includes(q) ||
        (b.city || "").toLowerCase().includes(q) ||
        (b.blurb || "").toLowerCase().includes(q);
      const matchesFilter =
        filter === "All" ||
        (filter === "Verified" && (b.gst || b.verified)) ||
        (filter === "Exporters" && b.exporter) ||
        (filter === "Top rated" && b.rating >= 4.0 && b.reviews > 0) ||
        (filter === "With reviews" && b.reviews > 0) ||
        (filter === "Mapped" && b.lat !== 0 && b.lng !== 0);
      return matchesQuery && matchesFilter;
    });
    // Own first, then highest platform rating (IndiaMART-style ranking signal)
    return [...filtered].sort((a, b) => {
      if (!!b.isOwn !== !!a.isOwn) return Number(!!b.isOwn) - Number(!!a.isOwn);
      const score = (x: typeof a) =>
        (x.rating || 0) * 20 + (x.reviews || 0) * 2 + (x.gst ? 5 : 0) + (x.verified ? 3 : 0);
      return score(b) - score(a);
    });
  }, [q, filter, directory]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title text-xl sm:text-2xl">Business Directory</h1>
          <p className="mt-0.5 text-xs text-ink-3">{SUBTITLE[view]}</p>
        </div>
        <div className="inline-flex shrink-0 rounded-full border border-line bg-card p-0.5">
          {(
            [
              { id: "list" as const, label: "List", icon: LayoutGrid },
              { id: "map" as const, label: "Map", icon: Map },
              { id: "foryou" as const, label: "For You", icon: Gem },
            ] as const
          ).map((v) => {
            const Icon = v.icon;
            return (
              <button
                key={v.id}
                type="button"
                onClick={() => changeView(v.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold transition",
                  view === v.id ? "bg-ink text-bg" : "text-ink-2 hover:text-ink",
                )}
              >
                <Icon className="size-3.5" /> {v.label}
              </button>
            );
          })}
        </div>
      </div>

      {view === "map" ? (
        <MapView />
      ) : view === "foryou" ? (
        <RecommendView />
      ) : (
        <>
          <div className="space-y-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3"
                aria-hidden
              />
              <input
                className="input input-search"
                placeholder="Search by business, category or city…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search directory"
              />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FILTERS.map((f) => (
                <button key={f} type="button" onClick={() => setFilter(f)}>
                  <Chip
                    className={
                      filter === f
                        ? "bg-brand font-semibold text-white"
                        : "bg-card font-semibold text-ink-2 hover:text-ink"
                    }
                  >
                    {f}
                  </Chip>
                </button>
              ))}
            </div>
            <p className="text-[11px] text-ink-3">
              {shown.length} business{shown.length === 1 ? "" : "es"}
              {live ? " · live" : ""}
              {userBusiness.name ? " · your listing is pinned first" : ""}
            </p>
          </div>

          {shown.length === 0 ? (
            <EmptyState
              title="No businesses yet"
              description={
                userBusiness.name
                  ? "No matches for this search. Clear filters to see your listing."
                  : "Add your business from Profile so it appears first in the directory."
              }
              action={
                <Link href="/profile" className={btn("primary", "sm")}>
                  {userBusiness.name ? "Edit your business" : "Set up your business"}
                </Link>
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {shown.map((b) => (
                <div key={b.id} className="relative">
                  {b.isOwn && (
                    <span className="absolute top-2.5 right-2.5 z-[1] inline-flex items-center gap-1 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold text-white shadow-soft">
                      <Star className="size-3 fill-current" /> Your business
                    </span>
                  )}
                  <BusinessCard business={b} />
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
