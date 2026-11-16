"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { readUrlParam, useUrlChoice, useUrlParam, writeUrlParam } from "@/lib/url-state";
import Link from "next/link";
import {
  BadgeCheck,
  Building2,
  ChevronRight,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  Search,
  Tag,
  X,
  StarFilled,
} from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/empty-state";
import { BusinessCard } from "@/components/business/business-card";
import { MapView } from "@/components/maps/map-view";
import { SkeletonGrid } from "@/components/ui/skeleton";
import { AskAiButton, AskAiPanel, supplierMatch } from "@/components/business/ask-ai-panel";
import { matchesIntent, type MarketIntent } from "@/lib/market-intent";
import { btn } from "@/components/ui/button";
import { bucketOf, categoryByKey, BUSINESS_CATEGORIES, OTHER_CATEGORY } from "@/lib/business-categories";
import { userBusinessAsDirectoryCard, useStore } from "@/lib/store";
import {
  DIRECTORY_PAGE_SIZE,
  fetchCategoryCounts,
  fetchDirectoryPage,
  fetchDistrictCounts,
  fetchOwnDistrict,
  searchDirectory,
  type CountRow,
  type DirectoryChip,
} from "@/lib/directory-data";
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

const SUBTITLE: Record<View, string> = {
  list: "Discover verified MSME businesses across India — your listing stays pinned first.",
  map: "Interactive map — explore verified businesses and suppliers by category.",
};

const VIEWS = [
  { id: "list" as const, label: "List", icon: LayoutGrid },
  { id: "map" as const, label: "Map", icon: MapIcon },
];

/* The two ways to browse, above the list. Search cuts across both. */
type Browse = "category" | "district";
const BROWSE_MODES = [
  { id: "category" as const, label: "By category", icon: Tag },
  { id: "district" as const, label: "By district", icon: MapPin },
];

/** Placeholder tiles while the real counts load. */
function TileSkeletons({ count, className }: { count: number; className: string }) {
  return (
    <div className={cn("grid gap-2.5", className)} aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="h-[62px] animate-pulse rounded-2xl border border-line bg-card-2" />
      ))}
    </div>
  );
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

  /* ?browse=district|category — which of the two tile sets leads. */
  const [browse, setBrowse] = useState<Browse>("category");
  const writeBrowseUrl = useUrlChoice(
    "browse",
    BROWSE_MODES.map((m) => m.id),
    "category",
    (v) => setBrowse(v as Browse),
  );

  function changeBrowse(next: Browse) {
    if (next === browse) return;
    setBrowse(next);
    writeBrowseUrl(next);
    // A fresh start in the other mode, not a half-applied drill-down.
    setDistrict(null);
    writeDistrictUrl(null);
    setCategory(null);
    writeCategoryUrl(null);
  }

  function selectDistrict(next: string | null, keepCategory = false) {
    setDistrict(next);
    writeDistrictUrl(next);
    /* Stepping to a different district clears the trade beneath it. Keeping it
       would land on "Packaging in Guntur" when the member picked Krishna, and
       usually on an empty list. Narrowing a chosen category by district (the
       category mode) is the exception — there the trade is the point. */
    if (next !== district && !keepCategory) {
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

  const userBusiness = useStore((s) => s.userBusiness);
  const authUser = useStore((s) => s.authUser);
  const live = useStore((s) => s.live);

  /* Real counts from the database (0266), not from whatever page is loaded —
     counting the store slice is how Hyderabad read "20 businesses" with
     1,261. `null` while loading, so the tiles can show skeletons. */
  const [districtCounts, setDistrictCounts] = useState<CountRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    fetchDistrictCounts()
      .then((rows) => alive && setDistrictCounts(rows))
      .catch(() => alive && setDistrictCounts([]));
    return () => {
      alive = false;
    };
  }, []);

  /* The member's own district is pinned first with a marker; the rest stay
     biggest first. Matched case-insensitively against the tile names. */
  const [ownDistrict, setOwnDistrict] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchOwnDistrict(authUser?.id).then((d) => alive && setOwnDistrict(d));
    return () => {
      alive = false;
    };
  }, [authUser?.id]);

  const districtTiles = useMemo(() => {
    if (!districtCounts) return null;
    const own = (ownDistrict || "").trim().toLowerCase();
    const mine = own ? districtCounts.find((d) => d.name.toLowerCase() === own) : undefined;
    return mine ? [mine, ...districtCounts.filter((d) => d !== mine)] : districtCounts;
  }, [districtCounts, ownDistrict]);
  const ownDistrictName = districtTiles?.[0] && ownDistrict &&
    districtTiles[0].name.toLowerCase() === ownDistrict.trim().toLowerCase()
    ? districtTiles[0].name
    : null;

  /* Raw category counts within the chosen district (or everywhere). These
     are the free-text values; the tiles sum them into taxonomy buckets, and
     the list filters by exactly the raw values in the picked bucket, so a
     tile's count and what opening it shows are the same set of rows. */
  const scopedDistrict = district && district !== ALL_DISTRICTS ? district : null;
  const [rawCategoryCounts, setRawCategoryCounts] = useState<CountRow[] | null>(null);
  useEffect(() => {
    let alive = true;
    setRawCategoryCounts(null);
    fetchCategoryCounts(scopedDistrict)
      .then((rows) => alive && setRawCategoryCounts(rows))
      .catch(() => alive && setRawCategoryCounts([]));
    return () => {
      alive = false;
    };
  }, [scopedDistrict]);

  const categoryCounts = useMemo(() => {
    if (!rawCategoryCounts) return null;
    const counts = new Map<string, number>();
    for (const r of rawCategoryCounts) {
      const key = bucketOf(r.name).key;
      counts.set(key, (counts.get(key) || 0) + r.count);
    }
    return [...BUSINESS_CATEGORIES, OTHER_CATEGORY]
      .map((cat) => ({ cat, count: counts.get(cat.key) || 0 }))
      .filter((x) => x.count > 0)
      .sort((a, b) => b.count - a.count);
  }, [rawCategoryCounts]);

  const selectedCategory = categoryByKey(category);

  /* The search box is debounced into `q`, and `q` goes to the server — the
     `search_directory` RPC matches name, owner, mobile (any format),
     category, city and district across EVERY listing. It deliberately
     ignores the district, category and chip filters: somebody typing a name
     or a number wants that business, not "no results in Packaging". */
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const [rows, setRows] = useState<Business[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestRef = useRef(0);

  /* A category filters by the exact category strings in its bucket, which
     come from the counts — so a category page waits for them. */
  const bucketCategories = useMemo(
    () =>
      category && rawCategoryCounts
        ? rawCategoryCounts.filter((r) => bucketOf(r.name).key === category).map((r) => r.name)
        : null,
    [category, rawCategoryCounts],
  );
  const waitingForIndex = !q && !!category && !rawCategoryCounts;

  async function loadPage(offset: number) {
    const req = ++requestRef.current;
    if (offset === 0) setLoading(true);
    else setLoadingMore(true);
    setLoadError(null);
    try {
      if (q) {
        const res = await searchDirectory(q, offset);
        if (req !== requestRef.current) return;
        if (res.error) setLoadError(res.error);
        setRows((prev) => (offset === 0 ? res.rows : [...prev, ...res.rows]));
        setHasMore(res.hasMore);
        setTotal(null);
      } else {
        const res = await fetchDirectoryPage({
          place: district && district !== ALL_DISTRICTS ? district : null,
          categories: category ? bucketCategories : null,
          chip: filter as DirectoryChip,
          offset,
        });
        if (req !== requestRef.current) return;
        if (res.error) setLoadError(res.error);
        setRows((prev) => (offset === 0 ? res.rows : [...prev, ...res.rows]));
        setTotal(res.total);
        setHasMore(
          res.total != null
            ? offset + res.rows.length < res.total
            : res.rows.length >= DIRECTORY_PAGE_SIZE,
        );
      }
    } catch (e) {
      // A thrown fetch must read as an error with Retry, never as "0 businesses".
      if (req === requestRef.current) setLoadError(e instanceof Error ? e.message : "Couldn’t load the directory");
    } finally {
      if (req === requestRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }

  // Any change of what is being asked for starts again from page one.
  useEffect(() => {
    if (waitingForIndex) return;
    void loadPage(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, district, category, filter, bucketCategories, waitingForIndex]);

  /* Infinite scroll, with the button below as the fallback. */
  const sentinelRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<() => void>(() => {});
  loadMoreRef.current = () => {
    if (!loading && !loadingMore && hasMore) void loadPage(rows.length);
  };
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMoreRef.current();
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [view]);

  /* Your own listing stays pinned first while browsing the unfiltered
     directory; everywhere else it takes its place in the results like any
     other row. */
  const ownCard = useMemo(
    () => userBusinessAsDirectoryCard(userBusiness, authUser?.id),
    [userBusiness, authUser?.id],
  );
  const pinOwn =
    !!ownCard && !q && !category && filter === "All" && (!district || district === ALL_DISTRICTS);

  const shown = useMemo(() => {
    const own = pinOwn ? ownCard : null;
    const seen = new Set<string>();
    const out: Business[] = [];
    if (own) {
      out.push({ ...own, isOwn: true });
      seen.add(own.id);
    }
    for (const b of rows) {
      const mine = !!authUser?.id && b.ownerId === authUser.id;
      if (own && (mine || b.id === own.id)) continue;
      if (seen.has(b.id)) continue;
      seen.add(b.id);
      out.push(mine ? { ...b, isOwn: true } : b);
    }
    return out;
  }, [rows, pinOwn, ownCard, authUser?.id]);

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

  const shownFinal = applyIntent(shown);
  const busy = loading || waitingForIndex;
  /* The count a member reads: the server's total while browsing, the rows
     found so far (with "+" while more pages exist) while searching. */
  const countLabel = busy
    ? "—"
    : intent
      ? String(shownFinal.length)
      : q
        ? `${shownFinal.length}${hasMore ? "+" : ""}`
        : String(total ?? shownFinal.length);
  const hasFilters =
    filter !== "All" || query.trim().length > 0 || category !== null || district !== null;

  function resetAll() {
    selectFilter("All");
    selectDistrict(null);
    selectCategory(null);
    setQuery("");
  }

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
                placeholder="Search by business, owner, mobile number, category or city…"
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

            {q ? (
              <p className="px-0.5 text-[12px] font-semibold text-ink-3">
                Searching every business — name, owner, mobile number, category and city.
                District and category filters are ignored while you search.
              </p>
            ) : (
              <>
                {/* Browse switch — category tiles or district tiles lead. */}
                <div
                  role="tablist"
                  aria-label="Browse the directory"
                  className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-bg p-1"
                >
                  {BROWSE_MODES.map((m) => {
                    const Icon = m.icon;
                    const active = browse === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => changeBrowse(m.id)}
                        className={cn(
                          "inline-flex h-9 items-center justify-center gap-1.5 rounded-xl text-[12.5px] font-bold transition",
                          active ? "bg-card text-ink shadow-sm" : "text-ink-3 hover:text-ink",
                        )}
                      >
                        <Icon className={cn("size-3.5", active ? "text-brand" : "")} />
                        {m.label}
                      </button>
                    );
                  })}
                </div>

                {/* Breadcrumb — the only thing that makes a two-level drill-down
                    navigable. It shows where you are and lets you step back one
                    level rather than clearing everything. */}
                {district || category ? (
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
                      {browse === "district" ? "All districts" : "All categories"}
                    </button>
                    {browse === "district" && district ? (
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
                    {browse === "category" && scopedDistrict ? (
                      <>
                        <ChevronRight className="size-3 text-ink-3" aria-hidden />
                        <span className="text-ink">{scopedDistrict}</span>
                      </>
                    ) : null}
                  </nav>
                ) : null}

                {/* District browsing. Every district with a listing, biggest
                    first by the real count, the member's own district pinned
                    at the front. A district's business count falls back to
                    city for listings with no district (see `placeOf`). */}
                {browse === "district" && !district ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
                        Browse by district
                      </span>
                      <span className="text-[11px] font-bold text-ink-3">{districtTiles?.length ?? ""}</span>
                    </div>
                    {!districtTiles ? (
                      <TileSkeletons count={8} className="grid-cols-2 sm:grid-cols-3 md:grid-cols-4" />
                    ) : districtTiles.length === 0 ? (
                      <p className="px-0.5 text-[12px] font-medium text-ink-3">No districts yet.</p>
                    ) : (
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                        {districtTiles.map(({ name, count }) => {
                          const mine = name === ownDistrictName;
                          return (
                            <button
                              key={name}
                              type="button"
                              onClick={() => selectDistrict(name)}
                              className={cn(
                                "flex items-center gap-2.5 rounded-2xl border bg-bg p-3 text-left transition hover:border-line-strong hover:bg-card-2",
                                mine ? "border-brand/40 ring-1 ring-brand/20" : "border-line",
                              )}
                              aria-label={`Open ${name}, ${count} business${count === 1 ? "" : "es"}${mine ? ", your district" : ""}`}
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
                                {mine ? (
                                  <span className="block text-[10px] font-extrabold tracking-wide text-brand uppercase">
                                    Your district
                                  </span>
                                ) : null}
                                <span className="block truncate text-[12.5px] leading-tight font-extrabold text-ink">
                                  {name}
                                </span>
                                <span className="text-[11px] font-semibold text-ink-3">
                                  {count.toLocaleString("en-IN")} business{count === 1 ? "" : "es"}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}

                {/* Category browsing — the Communities hub's own pattern: a
                    tile grid to browse, and "opening" one is just filtering the
                    same screen to that category, not navigating away. The
                    counts are for the chosen district when there is one, so a
                    tile never promises businesses that selecting it will not
                    show. */}
                {!category && (browse === "category" || district) ? (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between px-0.5">
                      <span className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
                        {scopedDistrict ? `Categories in ${scopedDistrict}` : "Categories"}
                      </span>
                      <span className="text-[11px] font-bold text-ink-3">{categoryCounts?.length ?? ""}</span>
                    </div>
                    {!categoryCounts ? (
                      <TileSkeletons count={6} className="grid-cols-3 sm:grid-cols-4 md:grid-cols-6" />
                    ) : (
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
                                {count.toLocaleString("en-IN")} business{count === 1 ? "" : "es"}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ) : null}

                {category ? (
                  <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-line bg-bg px-3 py-2.5">
                    <span
                      className="flex size-7 items-center justify-center rounded-lg"
                      style={{ backgroundColor: selectedCategory?.color ?? "#2563EB" }}
                    >
                      {selectedCategory ? <selectedCategory.icon className="size-3.5 text-white" /> : null}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[13px] font-extrabold text-ink">
                      {selectedCategory?.label ?? "Category"}
                    </span>
                    {/* Category mode: optionally narrow the trade to one district. */}
                    {browse === "category" && districtTiles && districtTiles.length > 0 ? (
                      <select
                        value={scopedDistrict ?? ""}
                        onChange={(e) => selectDistrict(e.target.value || null, true)}
                        className="h-8 max-w-[11rem] rounded-xl border border-line bg-card px-2 text-[12px] font-semibold text-ink outline-none focus:border-brand/40"
                        aria-label="Narrow by district"
                      >
                        <option value="">All districts</option>
                        {districtTiles.map((d) => (
                          <option key={d.name} value={d.name}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => selectCategory(null)}
                      className="text-[12px] font-bold text-brand hover:underline"
                    >
                      All categories
                    </button>
                  </div>
                ) : null}
              </>
            )}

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

                {/* The chips narrow browsing only; search looks everywhere. */}
                {!q && FILTERS.map((f) => {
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
                    onClick={resetAll}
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
                <MapIcon className="size-3.5" /> View on Maps →
              </button>
            </div>

            {/* Results count & Pinned info */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
              <p className="text-[12px] font-semibold text-ink-2">
                <span className="tabular-nums font-bold text-ink">{countLabel}</span>
                {" · "}
                {q ? (
                  <>
                    result{countLabel === "1" ? "" : "s"} for <span className="text-ink">“{q}”</span>
                  </>
                ) : (
                  <>
                    business{countLabel === "1" ? "" : "es"}
                    {selectedCategory && <span className="text-brand"> in {selectedCategory.label}</span>}
                    {scopedDistrict && <span className="text-brand"> · {scopedDistrict}</span>}
                  </>
                )}
                {live ? (
                  <span className="ml-2 inline-flex items-center gap-1 text-[11px] font-bold text-success">
                    <span className="size-1.5 rounded-full bg-success" /> Live
                  </span>
                ) : null}
              </p>
              {userBusiness.name ? (
                <p className="inline-flex items-center gap-1 text-[11px] font-bold text-brand">
                  <StarFilled className="size-3 text-brand" /> Your listing is pinned first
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
          {busy ? (
            <SkeletonGrid />
          ) : loadError && shownFinal.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="Couldn’t load the directory"
              description="Check your connection and try again."
              action={
                <button type="button" className={btn("outline", "sm")} onClick={() => void loadPage(0)}>
                  Retry
                </button>
              }
            />
          ) : shownFinal.length === 0 ? (
            <EmptyState
              icon={Building2}
              title={q ? `No results for “${q}”` : "No businesses found"}
              description={
                q
                  ? "Try a business or owner name, a mobile number, a category or a city."
                  : hasFilters
                  ? "Try clearing your search or category filters to see more listings."
                  : "Add your business from Profile so it appears first in the directory."
              }
              action={
                hasFilters ? (
                  <button
                    type="button"
                    className={btn("outline", "sm")}
                    onClick={resetAll}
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
          {/* Next page: loads itself as the sentinel scrolls near, and the
              button is there for when it doesn’t (or to load on purpose). */}
          <div ref={sentinelRef} aria-hidden />
          {!busy && hasMore ? (
            <div className="flex justify-center pb-4">
              <button
                type="button"
                className={btn("outline", "sm")}
                disabled={loadingMore}
                onClick={() => loadMoreRef.current()}
              >
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
