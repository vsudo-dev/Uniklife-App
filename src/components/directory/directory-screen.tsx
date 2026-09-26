"use client";

import { useEffect, useMemo, useState } from "react";
import { readUrlParam, useUrlChoice, useUrlParam, writeUrlParam } from "@/lib/url-state";
import Link from "next/link";
import {
  BadgeCheck,
  Building2,
  Filter,
  ChevronRight,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  Search,
  Star,
  Tag,
  X,
} from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/empty-state";
import { BusinessCard } from "@/components/business/business-card";
import { MapView } from "@/components/maps/map-view";
import { SkeletonGrid } from "@/components/ui/skeleton";
import { AskAiButton, AskAiPanel, supplierMatch } from "@/components/business/ask-ai-panel";
import { matchesIntent, type MarketIntent } from "@/lib/market-intent";
import { btn } from "@/components/ui/button";
import { bucketOf, categoryByKey, BUSINESS_CATEGORIES, OTHER_CATEGORY } from "@/lib/business-categories";
import {
  userBusinessAsDirectoryCard,
  useStore,
  type UserBusiness,
} from "@/lib/store";
import type { Business } from "@/lib/mock";
import { cn } from "@/lib/utils";
import {
  DISTRICT_ICON_RADIUS,
  DISTRICT_ICON_SIZE,
  districtIconFor,
  fetchDistrictIcons,
  type DistrictIconConfig,
} from "@/lib/district-icons";

const FILTERS = [
  { id: "All", label: "All" },
  { id: "Verified", label: "Verified" },
  { id: "Exporters", label: "Exporters" },
  { id: "Mapped", label: "On map" },
] as const;

type View = "list" | "map";

/* The explicit "every district" choice. A sentinel rather than null, because
   null means "has not chosen yet" and still shows the district step — this
   means "chosen, and the answer is all of them". */
const ALL_DISTRICTS = "__all__";

/**
 * Where a business sits, for browsing: its district, or its city when it has
 * no district yet.
 *
 * The fallback is not a convenience. `businesses.district` is filled by the
 * bulk importer and by the settings form, so a listing created any other way
 * has a city and nothing else — and district-only browsing would have made
 * those listings unreachable the moment the first business DID get a district,
 * because they would belong to no tile at all. Falling back to city means
 * every listing is always somewhere.
 *
 * For this member base the two mostly coincide: Hyderabad, Guntur, Kollam are
 * both the city somebody types and the district they are in.
 */
function placeOf(b: { district?: string; city?: string }): string {
  return (b.district || b.city || "").trim();
}

const SUBTITLE: Record<View, string> = {
  list: "Discover verified MSME businesses across India — your listing stays pinned first.",
  map: "Interactive Google Maps view — explore verified businesses and suppliers by category.",
};

const VIEWS = [
  { id: "list" as const, label: "Directory", icon: LayoutGrid },
  { id: "map" as const, label: "Google Map", icon: MapIcon },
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
  const [category, setCategory] = useState<string | null>(null);
  /* "Verified exporters in Packaging" is a real thing to send someone, and it
     was three clicks with no way to link to it. Category is free text — the
     list comes from the data — so it is read as a raw parameter. */
  const writeFilterUrl = useUrlChoice(
    "filter",
    FILTERS.map((item) => item.id),
    "All",
    setFilter,
  );
  const writeCategoryUrl = useUrlParam("category", (value) => setCategory(value));

  /* District is the first step of the drill-down and belongs in the URL for the
     same reason category does: "Packaging suppliers in Guntur" is a thing
     people send each other. */
  const [district, setDistrict] = useState<string | null>(null);
  /* Custom tile icons set in admin (0253); a district without one keeps the pin. */
  const [districtIcons, setDistrictIcons] = useState<DistrictIconConfig | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchDistrictIcons().then((cfg) => alive && setDistrictIcons(cfg));
    return () => {
      alive = false;
    };
  }, []);
  const writeDistrictUrl = useUrlParam("district", (value) => setDistrict(value));

  function selectDistrict(next: string | null) {
    setDistrict(next);
    writeDistrictUrl(next);
    /* Stepping to a different district clears the trade beneath it. Keeping it
       would land on "Packaging in Guntur" when the member picked Krishna, and
       usually on an empty list. */
    if (next !== district) {
      setCategory(null);
      writeCategoryUrl(null);
    }
  }

  function selectFilter(id: string) {
    setFilter(id);
    writeFilterUrl(id);
  }

  function selectCategory(next: string | null) {
    setCategory(next);
    writeCategoryUrl(next);
  }
  const [askOpen, setAskOpen] = useState(false);
  const [intent, setIntent] = useState<MarketIntent | null>(null);

  /* ?view=map is shareable, and back/forward moves between the two. */
  const writeViewUrl = useUrlChoice("view", ["list", "map"], "list", (v) => setView(v as View));

  // Legacy: a saved 'foryou' link means the list, and the stale param goes.
  useEffect(() => {
    if (readUrlParam("view") === "foryou") {
      writeUrlParam("view", null);
      setView("list");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function changeView(v: View) {
    setView(v);
    writeViewUrl(v);
  }

  const businesses = useStore((s) => s.businesses);
  const userBusiness = useStore((s) => s.userBusiness);
  const authUser = useStore((s) => s.authUser);
  const live = useStore((s) => s.live);

  const directory = useMemo(
    () => buildDirectoryList(businesses, userBusiness, authUser?.id),
    [businesses, userBusiness, authUser?.id],
  );

  /* Places that actually have a listing, biggest first.

     Derived from the businesses themselves rather than from the 58-district
     catalog the communities use, so a tile can never promise rows that
     selecting it will not show. See `placeOf` for why a listing with no
     district still gets a tile under its city. */
  const districtCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of directory) {
      const name = placeOf(b);
      if (name) counts.set(name, (counts.get(name) || 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [directory]);

  /* Within the chosen district, so the second step's counts match what opening
     a tile shows. With no district chosen — or the explicit "every district" —
     this is the whole directory, exactly as before. */
  const inDistrict = useMemo(
    () =>
      !district || district === ALL_DISTRICTS
        ? directory
        : directory.filter((b) => placeOf(b) === district),
    [directory, district],
  );

  /* Every business bucketed into one of the 13 industry categories (see
     lib/business-categories.ts) — this drives both the browsing tile grid
     and the category filter, so a tile's count and what selecting it shows
     are always the same set of rows. Empty buckets get no tile. */
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of inDistrict) counts.set(bucketOf(b.category).key, (counts.get(bucketOf(b.category).key) || 0) + 1);
    return [...BUSINESS_CATEGORIES, OTHER_CATEGORY]
      .map((cat) => ({ cat, count: counts.get(cat.key) || 0 }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [inDistrict]);

  const selectedCategory = categoryByKey(category);

  const q = query.trim().toLowerCase();

  function applyIntent<T extends { name: string; category?: string; city?: string; blurb?: string }>(
    list: T[],
  ) {
    if (!intent) return list;
    return list.filter((b) =>
      matchesIntent(intent, {
        text: `${b.name} ${b.category || ""} ${b.city || ""} ${b.blurb || ""}`,
        city: b.city,
      }),
    );
  }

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
        (filter === "Mapped" && b.lat !== 0 && b.lng !== 0);

      const matchesCategory = !category || bucketOf(b.category).key === category;

      /* Search deliberately cuts across the district. Somebody typing a
         business name wants that business, not "no results in Guntur" — the
         drill-down is for browsing, the search box is for finding. */
      const matchesDistrict =
        !!q ||
        !district ||
        district === ALL_DISTRICTS ||
        placeOf(b) === district;

      return matchesQuery && matchesFilter && matchesCategory && matchesDistrict;
    });

    return [...filtered].sort((a, b) => {
      if (!!b.isOwn !== !!a.isOwn) return Number(!!b.isOwn) - Number(!!a.isOwn);
      const score = (x: typeof a) => (x.gst ? 5 : 0) + (x.verified ? 3 : 0);
      return score(b) - score(a);
    });
  }, [q, filter, category, directory]);

  const shownFinal = applyIntent(shown);
  const loading = !useStore((s) => s.hydrated.businesses);
  const hasFilters = filter !== "All" || query.trim().length > 0 || category !== null;

  return (
    <div className="ub-directory mx-auto max-w-6xl space-y-4">
      <AskAiPanel
        open={askOpen}
        onClose={() => setAskOpen(false)}
        matchCount={intent ? shownFinal.length : null}
        matches={intent ? shownFinal.slice(0, 4).map(supplierMatch) : []}
        matchNoun="supplier"
        onShowAll={() =>
          document
            .getElementById("ub-directory-results")
            ?.scrollIntoView({ behavior: "smooth", block: "start" })
        }
        onApply={setIntent}
      />

      {/* ── Top Header ─────────────────────────────────────────── */}
      <header className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="flex size-10 items-center justify-center rounded-2xl bg-brand/10 text-brand shadow-sm">
              <Building2 className="size-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-[1.4rem] font-extrabold tracking-tight text-ink sm:text-[1.6rem]">
                Business Directory
              </h1>
              <p className="mt-0.5 text-[12.5px] font-medium text-ink-3">{SUBTITLE[view]}</p>
            </div>
          </div>
        </div>

        {/* 2-Way View Switcher: Directory List ⇄ Google Map */}
        <div
          role="tablist"
          aria-label="Directory views"
          className="inline-flex h-11 shrink-0 items-stretch rounded-2xl border border-line bg-card p-1 shadow-soft"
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
                  "inline-flex items-center justify-center gap-2 rounded-xl px-4 text-[13px] font-bold transition",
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

      {/* ── Main Content: Map or Directory List ───────────────── */}
      {view === "map" ? (
        <MapView initialCategory={category} onCategoryChange={setCategory} />
      ) : (
        <>
          {/* ── Search + Dynamic Category Carousel ──────────────── */}
          <section className="space-y-3.5 rounded-3xl border border-line bg-card p-3.5 shadow-card sm:p-4.5">
            {/* Search Input Bar */}
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-ink-3"
                aria-hidden
              />
              <input
                className={cn(
                  "w-full rounded-2xl border border-line bg-bg py-3 pr-10 pl-11",
                  "text-[14px] font-medium text-ink outline-none transition",
                  "placeholder:text-ink-3",
                  "focus:border-brand/40 focus:ring-4 focus:ring-brand/10",
                )}
                placeholder="Search by business name, category, products, or city…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Search directory"
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute top-1/2 right-3 flex size-7 -translate-y-1/2 items-center justify-center rounded-xl text-ink-3 transition hover:bg-card-2 hover:text-ink"
                  aria-label="Clear search"
                >
                  <X className="size-4" />
                </button>
              ) : null}
            </div>

            {/* Breadcrumb — the only thing that makes a two-level drill-down
                navigable. It shows where you are and lets you step back one
                level rather than clearing everything. */}
            {(district || category) && !q ? (
              <nav
                aria-label="Directory location"
                className="flex flex-wrap items-center gap-1.5 text-[12px] font-semibold"
              >
                <button
                  type="button"
                  onClick={() => {
                    selectDistrict(null);
                    selectCategory(null);
                  }}
                  className="text-brand hover:underline"
                >
                  All districts
                </button>
                {district ? (
                  <>
                    <ChevronRight className="size-3 text-ink-3" aria-hidden />
                    <button
                      type="button"
                      onClick={() => selectCategory(null)}
                      className={category ? "text-brand hover:underline" : "text-ink"}
                    >
                      {district === ALL_DISTRICTS ? "Every district" : district}
                    </button>
                  </>
                ) : null}
                {category ? (
                  <>
                    <ChevronRight className="size-3 text-ink-3" aria-hidden />
                    <span className="text-ink">{selectedCategory?.label ?? category}</span>
                  </>
                ) : null}
              </nav>
            ) : null}

            {/* District browsing — the first step.

                Members look for suppliers near them, and this platform is
                already organised by district: every member is auto-joined to
                their district community. So location comes before trade, which
                is also what the local directories people here already use
                (JustDial, Sulekha) do — city first, category second.

                Shown only when there is something to browse. Districts arrive
                with the bulk import; until then every business has a city and
                no district, and a grid of empty tiles would read as a broken
                directory rather than an empty one. When no business has a
                district this step disappears entirely and the screen behaves
                exactly as it did before. */}
            {districtCounts.length > 0 && !district && !category && !q ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
                    Browse by district
                  </span>
                  <span className="text-[11px] font-bold text-ink-3">{districtCounts.length}</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {districtCounts.map(({ name, count }) => (
                    <button
                      key={name}
                      type="button"
                      onClick={() => selectDistrict(name)}
                      className="flex items-center gap-2.5 rounded-2xl border border-line bg-bg p-3 text-left transition hover:border-line-strong hover:bg-card-2"
                      aria-label={`Open ${name}, ${count} business${count === 1 ? "" : "es"}`}
                    >
                      <span
                        className="flex shrink-0 items-center justify-center overflow-hidden bg-brand-soft"
                        style={{ width: DISTRICT_ICON_SIZE, height: DISTRICT_ICON_SIZE, borderRadius: DISTRICT_ICON_RADIUS }}
                      >
                        {districtIconFor(districtIcons, name) ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={districtIconFor(districtIcons, name) as string}
                            alt=""
                            loading="lazy"
                            className="size-full object-cover"
                          />
                        ) : (
                          <MapPin className="size-4 text-brand" />
                        )}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[12.5px] leading-tight font-extrabold text-ink">
                          {name}
                        </span>
                        <span className="text-[11px] font-semibold text-ink-3">
                          {count} business{count === 1 ? "" : "es"}
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => selectDistrict(ALL_DISTRICTS)}
                  className="text-[12px] font-bold text-brand hover:underline"
                >
                  Or browse every district by category →
                </button>
              </div>
            ) : null}

            {/* Category browsing — the Communities hub's own pattern: a
                tile grid to browse, and "opening" one is just filtering the
                same screen to that category, not navigating away.

                Second step now: the counts below are for the chosen district,
                so a tile never promises businesses that selecting it will not
                show. */}
            {!category && !q && (district || districtCounts.length === 0) ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Categories</span>
                  <span className="text-[11px] font-bold text-ink-3">{categoryCounts.length}</span>
                </div>
                <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
                  {categoryCounts.map(({ cat, count }) => {
                    const Icon = cat.icon;
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => selectCategory(cat.key)}
                        className="flex flex-col items-start gap-2 rounded-2xl border border-line bg-bg p-3 text-left transition hover:border-line-strong hover:bg-card-2"
                        aria-label={`Open ${cat.label}, ${count} business${count === 1 ? "" : "es"}`}
                      >
                        <span
                          className="flex size-9 items-center justify-center rounded-xl"
                          style={{ backgroundColor: cat.color }}
                        >
                          <Icon className="size-4 text-white" />
                        </span>
                        <span className="text-[12px] leading-tight font-extrabold text-ink">{cat.label}</span>
                        <span className="text-[11px] font-semibold text-ink-3">
                          {count} business{count === 1 ? "" : "es"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : category ? (
              <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-bg px-3 py-2.5">
                <span
                  className="flex size-7 items-center justify-center rounded-lg"
                  style={{ backgroundColor: selectedCategory?.color ?? "#2563EB" }}
                >
                  {selectedCategory ? <selectedCategory.icon className="size-3.5 text-white" /> : null}
                </span>
                <span className="flex-1 truncate text-[13px] font-extrabold text-ink">
                  {selectedCategory?.label ?? "Category"}
                </span>
                <button
                  type="button"
                  onClick={() => selectCategory(null)}
                  className="text-[12px] font-bold text-brand hover:underline"
                >
                  All categories
                </button>
              </div>
            ) : null}

            {/* AI Assistant Hook & Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <AskAiButton onClick={() => setAskOpen(true)} />
                {intent ? (
                  <button
                    type="button"
                    onClick={() => setIntent(null)}
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-ai/30 bg-ai/[0.06] px-3 text-[12px] font-semibold text-ai transition hover:bg-ai/12"
                  >
                    <X className="size-3" /> Clear AI filter
                  </button>
                ) : null}

                {FILTERS.map((f) => {
                  const active = filter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => selectFilter(f.id)}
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
                      selectFilter("All");
                      selectCategory(null);
                      setQuery("");
                    }}
                    className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-bold text-ink-3 transition hover:text-ink"
                  >
                    <X className="size-3" /> Reset all
                  </button>
                ) : null}
              </div>

              {/* View on Google Map Shortcut */}
              <button
                type="button"
                onClick={() => changeView("map")}
                className="inline-flex items-center gap-1.5 text-[12px] font-bold text-brand hover:underline"
              >
                <MapIcon className="size-3.5" /> View on Google Map →
              </button>
            </div>

            {/* Results count & Pinned info */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
              <p className="text-[12px] font-semibold text-ink-2">
                <span className="tabular-nums font-bold text-ink">
                  {loading ? "—" : shownFinal.length}
                </span>
                {" · "}
                business{shownFinal.length === 1 ? "" : "es"}
                {selectedCategory && <span className="text-brand"> in {selectedCategory.label}</span>}
                {live ? (
                  <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-bold text-success">
                    <span className="size-1.5 rounded-full bg-success" /> Live
                  </span>
                ) : null}
              </p>
              {userBusiness.name ? (
                <p className="inline-flex items-center gap-1 text-[11px] font-bold text-brand">
                  <Star className="size-3 fill-brand" /> Your listing is pinned first
                </p>
              ) : (
                <Link href="/profile" className="text-[11px] font-bold text-brand hover:underline">
                  Add your business →
                </Link>
              )}
            </div>
          </section>

          {/* ── Results: Equal-Height B2B Business Cards Grid ───── */}
          <div id="ub-directory-results" className="scroll-mt-20" aria-hidden />
          {loading ? (
            <SkeletonGrid />
          ) : shownFinal.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="No businesses found"
              description={
                hasFilters
                  ? "Try clearing your search or category filters to see more listings."
                  : "Add your business from Profile so it appears first in the directory."
              }
              action={
                hasFilters ? (
                  <button
                    type="button"
                    className={btn("outline", "sm")}
                    onClick={() => {
                      selectFilter("All");
                      selectCategory(null);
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
              {shownFinal.map((b) => (
                <BusinessCard key={b.id || b.slug || b.name} business={b} />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
