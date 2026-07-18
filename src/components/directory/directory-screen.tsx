"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Building2,
  Gem,
  LayoutGrid,
  Map,
  Search,
  Star,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { BusinessCard } from "@/components/market/market-cards";
import { MapView } from "@/components/maps/map-view";
import { RecommendView } from "@/components/recommend/recommend-screen";
import { btn } from "@/components/ui/button";
import {
  userBusinessAsDirectoryCard,
  useStore,
  type UserBusiness,
} from "@/lib/store";
import type { Business } from "@/lib/mock";
import { cn } from "@/lib/utils";

const FILTERS = [
  { id: "All", label: "All" },
  { id: "Verified", label: "Verified" },
  { id: "Top rated", label: "Top rated" },
  { id: "With reviews", label: "With reviews" },
  { id: "Exporters", label: "Exporters" },
  { id: "Mapped", label: "On map" },
] as const;

type View = "list" | "map" | "foryou";

const SUBTITLE: Record<View, string> = {
  list: "Discover verified businesses — your listing stays pinned first.",
  map: "Live pins from the directory — suppliers, buyers and partners near you.",
  foryou: "AI recommendations that grow your business — with reasons you can see.",
};

const VIEWS = [
  { id: "list" as const, label: "Directory", icon: LayoutGrid },
  { id: "map" as const, label: "Map", icon: Map },
  { id: "foryou" as const, label: "For You", icon: Gem },
];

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
  const liveOwn = businesses.filter((b) => b.isOwn || (authId && b.ownerId === authId));
  const head = liveOwn.length
    ? liveOwn.map((b) => ({ ...b, isOwn: true as const }))
    : own
      ? [own]
      : [];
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
  const [filter, setFilter] = useState<string>("All");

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
    return [...filtered].sort((a, b) => {
      if (!!b.isOwn !== !!a.isOwn) return Number(!!b.isOwn) - Number(!!a.isOwn);
      const score = (x: typeof a) =>
        (x.rating || 0) * 20 + (x.reviews || 0) * 2 + (x.gst ? 5 : 0) + (x.verified ? 3 : 0);
      return score(b) - score(a);
    });
  }, [q, filter, directory]);

  const hasFilters = filter !== "All" || query.trim().length > 0;

  return (
    <div className="ub-directory mx-auto max-w-5xl space-y-5">
      {/* ── Header ─────────────────────────────────────────────── */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <Building2 className="size-4.5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-[1.35rem] font-extrabold tracking-tight text-ink sm:text-[1.5rem]">
                Business Directory
              </h1>
              <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3">{SUBTITLE[view]}</p>
            </div>
          </div>
        </div>

        {/* View switch — brand-active, equal height */}
        <div
          role="tablist"
          aria-label="Directory views"
          className="inline-flex h-10 shrink-0 items-stretch rounded-xl border border-line bg-card p-1 shadow-soft"
        >
          {VIEWS.map((v) => {
            const Icon = v.icon;
            const active = view === v.id;
            return (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => changeView(v.id)}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-[10px] px-3.5 text-[12.5px] font-bold transition",
                  active
                    ? "bg-brand text-white shadow-sm"
                    : "text-ink-2 hover:bg-card-2 hover:text-ink",
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                <span>{v.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {view === "map" ? (
        <MapView />
      ) : view === "foryou" ? (
        <RecommendView />
      ) : (
        <>
          {/* ── Search + filters ───────────────────────────────── */}
          <section className="space-y-3 rounded-2xl border border-line bg-card p-3.5 shadow-soft sm:p-4">
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3"
                aria-hidden
              />
              <input
                className={cn(
                  "w-full rounded-xl border border-line bg-bg py-2.5 pr-10 pl-10",
                  "text-[14px] font-medium text-ink outline-none transition",
                  "placeholder:text-ink-3",
                  "focus:border-brand/40 focus:ring-4 focus:ring-brand/10",
                )}
                placeholder="Search by name, category or city…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search directory"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute top-1/2 right-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-3 transition hover:bg-card-2 hover:text-ink"
                  aria-label="Clear search"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {FILTERS.map((f) => {
                const active = filter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFilter(f.id)}
                    className={cn(
                      "inline-flex h-8 items-center rounded-full border px-3 text-[12px] font-bold transition",
                      active
                        ? "border-brand bg-brand text-white shadow-sm"
                        : "border-line bg-bg text-ink-2 hover:border-line-strong hover:bg-card-2 hover:text-ink",
                    )}
                  >
                    {f.id === "Verified" ? (
                      <BadgeCheck className={cn("mr-1 size-3.5", active ? "text-white" : "text-brand")} />
                    ) : null}
                    {f.label}
                  </button>
                );
              })}
              {hasFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setFilter("All");
                    setQuery("");
                  }}
                  className="ml-auto inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-bold text-ink-3 transition hover:text-ink"
                >
                  <X className="size-3" /> Clear
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
              <p className="text-[12px] font-semibold text-ink-2">
                <span className="tabular-nums text-ink">{shown.length}</span>
                {" · "}
                business{shown.length === 1 ? "" : "es"}
                {live ? (
                  <span className="ml-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-success">
                    <span className="size-1.5 rounded-full bg-success" /> Live
                  </span>
                ) : null}
              </p>
              {userBusiness.name ? (
                <p className="inline-flex items-center gap-1 text-[11px] font-bold text-brand">
                  <Star className="size-3 fill-brand" /> Your listing is pinned first
                </p>
              ) : (
                <Link
                  href="/profile"
                  className="text-[11px] font-bold text-brand hover:underline"
                >
                  Add your business →
                </Link>
              )}
            </div>
          </section>

          {/* ── Results — equal-height B2B grid (not masonry) ──── */}
          {shown.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No businesses found"
              description={
                hasFilters
                  ? "Try clearing search or filters to see more listings."
                  : "Add your business from Profile so it appears first in the directory."
              }
              action={
                hasFilters ? (
                  <button
                    type="button"
                    className={btn("outline", "sm")}
                    onClick={() => {
                      setFilter("All");
                      setQuery("");
                    }}
                  >
                    Clear filters
                  </button>
                ) : (
                  <Link href="/profile" className={btn("primary", "sm")}>
                    Set up your business
                  </Link>
                )
              }
            />
          ) : (
            <div className="grid auto-rows-fr gap-3.5 sm:grid-cols-2">
              {shown.map((b) => (
                <BusinessCard key={b.id || b.slug || b.name} business={b} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
