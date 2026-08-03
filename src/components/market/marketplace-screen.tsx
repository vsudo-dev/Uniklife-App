"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useVoiceInput } from "@/lib/use-voice-input";
import {
  ArrowRight,
  Check,
  ClipboardList,
  Map as MapIcon,
  MapPin,
  Mic,
  Package,
  Search,
  SlidersHorizontal,
  Sparkles,
  Store,
  Truck,
  X,
} from "lucide-react";
import { AskAiButton, AskAiPanel } from "@/components/market/ask-ai-panel";
import { SearchSuggest } from "@/components/market/search-suggest";
import {
  budgetCeilingOf,
  formatRupees,
  parseMarketIntent,
  type MarketIntent,
} from "@/lib/market-intent";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonGrid } from "@/components/ui/skeleton";
import { BusinessCard, ProductCard, RfqCard } from "@/components/market/market-cards";
import { btn } from "@/components/ui/button";
import { openComposer, openCreateSheet, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Tab = "products" | "suppliers" | "rfqs";

/**
 * "Requirements", not "RFQs".
 *
 * RFQ is procurement jargon borrowed from global B2B platforms. It is precise
 * and it is also three letters that mean nothing to a fabricator in Nizamabad
 * opening this for the first time — and a tab nobody can decode is a tab
 * nobody presses. "Requirements" is the word these owners already use out
 * loud, and it costs the platform nothing to speak first.
 *
 * The URL, the table, the RPCs and the code all still say rfq. Renaming the
 * label is a copy change; renaming the schema would be a migration, and the
 * two are not the same size of decision.
 */
const TABS = [
  { id: "products" as const, label: "Products", icon: Package },
  { id: "suppliers" as const, label: "Suppliers", icon: Truck },
  { id: "rfqs" as const, label: "Requirements", icon: ClipboardList },
];

const PRODUCT_FILTERS = [
  { id: "All", label: "All" },
  { id: "Top rated", label: "Top rated" },
  { id: "Fast reply", label: "Fast reply" },
] as const;

const SUPPLIER_FILTERS = [
  { id: "All", label: "All" },
  { id: "Verified", label: "Verified" },
  { id: "Top rated", label: "Top rated" },
  { id: "Exporters", label: "Exporters" },
] as const;

/**
 * One plain line under each tab saying what happens here.
 *
 * Icons and a one-word label are enough for someone who already knows the
 * pattern from another platform. For a first-time owner they are a guess, and
 * the cheapest fix for that is a sentence — cheaper than an onboarding tour,
 * and it keeps working on the fiftieth visit instead of being dismissed once.
 *
 * Each one names the outcome, not the feature: what you get, and who contacts
 * whom.
 */
const SUBTITLE: Record<Tab, string> = {
  products: "What sellers have ready. Ask any of them for a price.",
  suppliers: "Sellers who can quote you now. To browse the whole network, use the directory.",
  rfqs: "Post what you need. Verified sellers send you quotes.",
};

export function MarketplaceScreen() {
  const products = useStore((s) => s.products);
  const businesses = useStore((s) => s.businesses);
  const rfqs = useStore((s) => s.rfqs);
  const live = useStore((s) => s.live);

  /**
   * The tab lives in the URL.
   *
   * Two reasons, and the second is the one that forced it. You could not link
   * anyone to the Requirements tab — every share of this page landed on
   * Products, which for a marketplace whose whole pitch is "post what you
   * need" is a strange place to always arrive.
   *
   * And the right rail is rendered by the layout, not by this screen, so tab
   * state held in `useState` was invisible to it. That is why the rail showed
   * "Post a requirement" while you browsed products: it had no way to know
   * which tab you were on.
   *
   * `replace` rather than `push` so switching tabs does not stack history
   * entries — back should leave the marketplace, not walk you through every
   * tab you glanced at.
   */
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const tab: Tab =
    tabParam === "suppliers" || tabParam === "rfqs" ? tabParam : "products";

  function setTab(next: Tab) {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "products") params.delete("tab");
    else params.set("tab", next);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  /**
   * A sentence that survived a trip through sign-in.
   *
   * The suggest dropdown offers "Sign in to post this" when nothing matches,
   * and sends the typed sentence along as `post`. Coming back to an empty
   * marketplace would lose precisely what the button promised to use — the
   * same failure the footer was just fixed for, only spread across a round
   * trip where it is harder to notice.
   *
   * Consumed once and stripped from the URL, so a refresh or a back-navigation
   * does not reopen the sheet on a requirement the person may have already
   * decided against.
   */
  const signedIn = useStore((s) => !!s.authUser?.id);
  const postParam = searchParams.get("post");
  const postConsumed = useRef(false);

  useEffect(() => {
    if (postConsumed.current || !postParam) return;
    /* Wait for the session rather than dropping it — on a cold load after
       sign-in the store fills in a moment later, and acting too early would
       send them to the profile gate holding nothing. */
    if (!signedIn) return;
    postConsumed.current = true;

    const parsed = parseMarketIntent(postParam);
    openCreateSheet("requirement", {
      prefill: {
        title: postParam.trim(),
        quantity: parsed.quantity,
        budget: parsed.maxBudget ? formatRupees(parsed.maxBudget) : undefined,
        city: parsed.city,
      },
    });

    const params = new URLSearchParams(searchParams.toString());
    params.delete("post");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [postParam, signedIn, searchParams, pathname, router]);

  const [query, setQuery] = useState("");
  /* The assistant filters the list you are already looking at, so its result
     lives beside the ordinary query rather than replacing the page. */
  const [askOpen, setAskOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  /* Opened by typing or focus; closed on pick, Escape or click-away. */
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [intent, setIntent] = useState<MarketIntent | null>(null);
  const [productFilter, setProductFilter] = useState<string>("All");
  const [supplierFilter, setSupplierFilter] = useState<string>("All");

  /**
   * Your district first.
   *
   * Trade here is local before it is anything else — who in my city makes this,
   * who can I drive to, who does my neighbour already buy from. A national list
   * sorted by rating buries the Guntur supplier a Guntur buyer actually wants
   * under twenty in Hyderabad.
   *
   * On by default when we know the viewer's city, because the default is the
   * setting almost nobody changes and it should therefore be the one that is
   * usually right.
   */
  const myCity = useStore((s) => s.userProfile.city)?.trim() || "";
  const [nearOnly, setNearOnly] = useState(true);
  const cityFilterOn = nearOnly && !!myCity;

  /* One voice implementation, shared with the Ask AI panel — see the note in
     lib/use-voice-input. */
  const voice = useVoiceInput({
    onInterim: setQuery,
    onFinal: setQuery,
  });

  const q = query.trim().toLowerCase();
  const inMyCity = (city?: string | null) =>
    !!city && city.trim().toLowerCase() === myCity.toLowerCase();

  const shownProducts = useMemo(() => {
    const list = products.filter((p) => {
      const matchesQuery =
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.seller.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q);
      const matchesFilter =
        productFilter === "All" ||
        (productFilter === "Top rated" && p.rating >= 4) ||
        (productFilter === "Fast reply" &&
          /min|h\b|hour|same/i.test(p.response || ""));
      return matchesQuery && matchesFilter;
    });
    return [...list].sort((a, b) => (b.rating || 0) - (a.rating || 0));
  }, [products, q, productFilter]);

  const shownBusinesses = useMemo(() => {
    const list = businesses.filter((b) => {
      const matchesQuery =
        !q ||
        b.name.toLowerCase().includes(q) ||
        (b.category || "").toLowerCase().includes(q) ||
        (b.city || "").toLowerCase().includes(q) ||
        (b.blurb || "").toLowerCase().includes(q);
      const matchesFilter =
        supplierFilter === "All" ||
        (supplierFilter === "Verified" && (b.gst || b.verified)) ||
        (supplierFilter === "Exporters" && b.exporter) ||
        (supplierFilter === "Top rated" && b.rating >= 4 && b.reviews > 0);
      return matchesQuery && matchesFilter;
    });
    return [...list].sort((a, b) => {
      const score = (x: typeof a) =>
        (x.rating || 0) * 20 + (x.reviews || 0) * 2 + (x.gst ? 5 : 0);
      return score(b) - score(a);
    });
  }, [businesses, q, supplierFilter]);

  const shownRfqs = useMemo(() => {
    if (!q) return rfqs;
    return rfqs.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        (r.category || "").toLowerCase().includes(q) ||
        (r.city || "").toLowerCase().includes(q),
    );
  }, [rfqs, q]);

  /**
   * Narrow to the viewer's city — but never to nothing.
   *
   * A district default is only an improvement while the district has stock. On
   * a platform this young most cities have a handful of listings and some have
   * none, so a strict filter would hand a brand-new user in Nizamabad an empty
   * marketplace and no clue that the rest of the state was one toggle away.
   * Emptiness reads as "this product is dead", not as "your filter is narrow".
   *
   * So the narrowing yields, and says so. `widened` drives a line telling the
   * reader what happened, because a filter that silently ignores itself is its
   * own kind of confusing.
   */
  function narrowToCity<T>(list: T[], cityOf: (item: T) => string | undefined | null) {
    if (!cityFilterOn) return { list, widened: false };
    const near = list.filter((item) => inMyCity(cityOf(item)));
    if (near.length === 0) return { list, widened: list.length > 0 };
    return { list: near, widened: false };
  }

  /**
   * The assistant's filter, layered on the ordinary one.
   *
   * Applied here rather than by rewriting the search box so the reader can see
   * both at once — what they typed, and what the assistant made of it.
   */
  function applyIntent<T>(
    list: T[],
    get: (item: T) => { text: string; city?: string | null; budget?: string | null },
  ) {
    if (!intent) return list;
    const words = intent.keywords.toLowerCase().split(/\s+/).filter(Boolean);
    return list.filter((item) => {
      const f = get(item);
      const hay = f.text.toLowerCase();
      if (words.length && !words.some((w) => hay.includes(w))) return false;
      if (intent.city && (f.city || "").toLowerCase() !== intent.city.toLowerCase()) {
        return false;
      }
      if (intent.maxBudget) {
        const low = budgetCeilingOf(f.budget);
        /* A listing with no stated budget is not excluded — absence of a price
           is not evidence it is too expensive, and dropping it would hide
           exactly the suppliers worth asking. */
        if (low !== null && low > intent.maxBudget) return false;
      }
      return true;
    });
  }

  const productsNear = narrowToCity(shownProducts, (p) => p.city);
  const businessesNear = narrowToCity(shownBusinesses, (b) => b.city);
  const rfqsNear = narrowToCity(shownRfqs, (r) => r.city);

  const shownProductsFinal = applyIntent(productsNear.list, (p) => ({
    text: `${p.title} ${p.seller} ${p.city}`,
    city: p.city,
    budget: p.price,
  }));
  const shownBusinessesFinal = applyIntent(businessesNear.list, (b) => ({
    text: `${b.name} ${b.category} ${b.city} ${b.blurb}`,
    city: b.city,
  }));
  const shownRfqsFinal = applyIntent(rfqsNear.list, (r) => ({
    text: `${r.title} ${r.category} ${r.city}`,
    city: r.city,
    budget: r.budget,
  }));
  const widened =
    tab === "products"
      ? productsNear.widened
      : tab === "suppliers"
        ? businessesNear.widened
        : rfqsNear.widened;

  /**
   * Has real data arrived?
   *
   * `live` flips when the first payload lands. Until then the lists are empty
   * because nothing has loaded — not because there is nothing — and saying "No
   * products found" in that window tells an owner their listings are gone.
   *
   * Only treated as loading while the lists are genuinely empty: once anything
   * is on screen, a slow revalidation should not blank it out again.
   */
  const hydrated = useStore((s) => s.hydrated);
  /* Per tab, because the collections arrive independently. Asking the global
     `live` flag meant a payload carrying businesses but not products marked
     the products tab as loaded-and-empty — the "0 · products · in Hyderabad"
     a signed-in owner reported seeing with their real identity already on
     screen. */
  const loading =
    tab === "products"
      ? !hydrated.products
      : tab === "suppliers"
        ? !hydrated.businesses
        : !hydrated.rfqs;

  const activeFilter = tab === "products" ? productFilter : tab === "suppliers" ? supplierFilter : "All";
  const hasFilters = activeFilter !== "All" || query.trim().length > 0;

  function clearFilters() {
    setQuery("");
    setProductFilter("All");
    setSupplierFilter("All");
  }

  const resultCount =
    tab === "products"
      ? shownProductsFinal.length
      : tab === "suppliers"
        ? shownBusinessesFinal.length
        : shownRfqsFinal.length;

  const resultLabel =
    tab === "products"
      ? `product${resultCount === 1 ? "" : "s"}`
      : tab === "suppliers"
        ? `supplier${resultCount === 1 ? "" : "s"}`
        : `requirement${resultCount === 1 ? "" : "s"}`;

  return (
    <div className="ub-marketplace mx-auto max-w-5xl space-y-5">
      {/* ── Header ─────────────────────────────────────────────── */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-xl bg-market/15 text-market">
              <Store className="size-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-[1.35rem] font-extrabold tracking-tight text-ink sm:text-[1.5rem]">
                Marketplace
              </h1>
              <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3">{SUBTITLE[tab]}</p>
            </div>
          </div>

          {/*
           * No CTAs in the header.
           *
           * Offering both actions here meant the RFQ tab showed "Post a
           * requirement" three times in one viewport — header, prompt banner and
           * the row above the results — and the header pair was the one with no
           * context around it. Each tab now carries the one action that belongs
           * to it, in the prompt banner directly above its results.
           */}
        </div>

        <div
          role="tablist"
          aria-label="Marketplace views"
          className="inline-flex h-10 shrink-0 items-stretch rounded-xl border border-line bg-card p-1 shadow-soft"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={cn(
                  "inline-flex items-center justify-center gap-1.5 rounded-[10px] px-3.5 text-[12.5px] font-bold transition",
                  active
                    ? "bg-market text-white shadow-sm"
                    : "text-ink-2 hover:bg-card-2 hover:text-ink",
                )}
              >
                <Icon className="size-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* ── One search row, two filter controls ─────────────────
          Before this there were seven simultaneous controls above the results:
          Ask AI, Clear AI filter, Hyderabad, Everywhere, All, Top rated, Fast
          reply. That is seven decisions asked of somebody who came to look at
          products, and for a first-time owner it reads as a control panel
          rather than a shop.

          Now: one field that handles typing, speaking and asking; one location
          pill, because locality is the strongest relevance signal this audience
          has; and one Filters button carrying the rest with a count when any
          are on. Two visible controls instead of seven, with nothing removed. */}
      <section className="sticky top-[3.25rem] z-20 space-y-3 rounded-2xl border border-line bg-card p-3.5 shadow-soft sm:static sm:p-4">
        {/* Search, voice and AI are one field, not three stacked entry points.
            Presenting them separately implied three different tools; they are
            three ways of saying the same thing. */}
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <input
            className={cn(
              "h-12 w-full rounded-xl border border-line bg-bg pl-10",
              "text-[14px] font-medium text-ink outline-none transition",
              "placeholder:text-ink-3 focus:border-market/40 focus:ring-2 focus:ring-market/15",
              voice.available ? "pr-[5.25rem]" : "pr-[3.25rem]",
            )}
            placeholder="What are you looking for?"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSuggestOpen(true);
            }}
            onFocus={() => setSuggestOpen(true)}
            aria-label="Search the marketplace"
          />

          <div className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1">
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="flex size-8 items-center justify-center rounded-lg text-ink-3 transition hover:bg-card-2 hover:text-ink"
                aria-label="Clear search"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
            {voice.available ? (
              <button
                type="button"
                onClick={voice.toggle}
                aria-pressed={voice.listening}
                aria-label={voice.listening ? "Stop listening" : "Search by voice"}
                className={cn(
                  "flex size-8 items-center justify-center rounded-lg transition",
                  voice.listening
                    ? "bg-danger/12 text-danger"
                    : "text-ink-3 hover:bg-card-2 hover:text-ink",
                )}
              >
                <Mic className={cn("size-4", voice.listening && "animate-pulse")} />
              </button>
            ) : null}
            {/* Icon-only, purple, inside the field. Purple means AI everywhere
                in this product; orange means "do the main thing on this page".
                Keeping them distinct is why this is not an orange button. */}
            <button
              type="button"
              onClick={() => setAskOpen(true)}
              aria-label="Ask AI to find this for you"
              title="Ask AI"
              className="flex size-8 items-center justify-center rounded-lg text-ai transition hover:bg-ai/10"
            >
              <Sparkles className="size-4" />
            </button>
          </div>

          {/* Answers, not just a shorter list. See search-suggest.tsx. */}
          <SearchSuggest
            query={query}
            open={suggestOpen}
            products={products}
            businesses={businesses}
            rfqs={rfqs}
            onClose={() => setSuggestOpen(false)}
            onAskAi={() => setAskOpen(true)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* The one filter that stays visible. Locality decides both relevance
              and trust here, so it is never more than one tap away. */}
          {myCity ? (
            <button
              type="button"
              onClick={() => setNearOnly((v) => !v)}
              aria-pressed={cityFilterOn}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-bold transition",
                cityFilterOn
                  ? "border-market bg-market text-white shadow-sm"
                  : "border-line bg-bg text-ink-2 hover:border-line-strong hover:bg-card-2 hover:text-ink",
              )}
            >
              <MapPin className="size-3.5" />
              {cityFilterOn ? myCity : "Everywhere"}
            </button>
          ) : null}

          {tab !== "rfqs" ? (
            <div className="relative">
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                aria-expanded={filtersOpen}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[12.5px] font-bold transition",
                  activeFilter !== "All"
                    ? "border-market/40 bg-market/10 text-market"
                    : "border-line bg-bg text-ink-2 hover:border-line-strong hover:bg-card-2 hover:text-ink",
                )}
              >
                <SlidersHorizontal className="size-3.5" />
                Filters
                {activeFilter !== "All" ? <span aria-hidden>· 1</span> : null}
              </button>

              {filtersOpen ? (
                <>
                  <button
                    type="button"
                    aria-label="Close filters"
                    onClick={() => setFiltersOpen(false)}
                    className="fixed inset-0 z-30 cursor-default sm:bg-transparent"
                  />
                  {/* Sheet on a phone, dropdown from sm up. Full-width rows
                      rather than chips: a chip small enough to fit seven across
                      is too small to read and too small to hit. */}
                  <div
                    role="dialog"
                    aria-label="Filters"
                    className={cn(
                      "z-40 overflow-hidden border border-line bg-card shadow-lift",
                      "fixed inset-x-0 bottom-0 rounded-t-2xl",
                      "sm:absolute sm:inset-x-auto sm:top-11 sm:bottom-auto sm:left-0 sm:w-56 sm:rounded-xl",
                    )}
                  >
                    <p className="border-b border-line px-4 py-2.5 text-[11px] font-extrabold tracking-wide text-ink-3 uppercase">
                      Show
                    </p>
                    <div className="p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] sm:pb-1.5">
                      {(tab === "products" ? PRODUCT_FILTERS : SUPPLIER_FILTERS).map((f) => {
                        const active = activeFilter === f.id;
                        return (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => {
                              if (tab === "products") setProductFilter(f.id);
                              else setSupplierFilter(f.id);
                              setFiltersOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-[13.5px] font-semibold transition",
                              active ? "bg-market/10 text-market" : "text-ink-2 hover:bg-card-2 hover:text-ink",
                            )}
                          >
                            <Check className={cn("size-4 shrink-0", !active && "opacity-0")} />
                            {f.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}

          {intent ? (
            <button
              type="button"
              onClick={() => setIntent(null)}
              className="inline-flex h-9 items-center gap-1 rounded-full border border-ai/30 bg-ai/[0.06] px-3 text-[12.5px] font-semibold text-ai transition hover:bg-ai/12"
            >
              <X className="size-3" /> Clear AI filter
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] font-semibold text-ink-2">
            {loading ? (
              <span className="text-ink-3">Loading…</span>
            ) : (
              <>
                <span className="tabular-nums text-ink">{resultCount}</span>
                {"· "}
                {resultLabel}
              </>
            )}
            {myCity && !loading ? (
              widened ? (
                <span className="text-[11px] font-medium text-ink-3">
                  · nothing in {myCity} yet, showing everywhere
                </span>
              ) : cityFilterOn ? (
                <span className="text-[11px] font-bold text-market">· in {myCity}</span>
              ) : null
            ) : null}
          </p>
          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-[12px] font-bold text-ink-3 transition hover:text-ink"
            >
              <X className="size-3" /> Clear
            </button>
          ) : null}
        </div>
      </section>

      {/* ── Tab content ────────────────────────────────────────── */}
      {tab === "products" ? (
        <div className="space-y-3.5">
          {/* The sell-side twin of the RFQ prompt: the person browsing listings is
              the one with something to list. Same shape, same position. */}
          <div className="flex flex-col gap-3 rounded-2xl border border-market/25 bg-market/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold text-ink">Have something to sell?</p>
              <p className="mt-0.5 text-[12px] leading-snug text-ink-2">
                List one product — buyers find you and send enquiries straight to your inbox.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreateSheet("product")}
              className={btn("market", "sm", "shrink-0")}
            >
              Post a product
            </button>
          </div>

          {loading ? (
          <SkeletonGrid className="lg:grid-cols-3 2xl:grid-cols-4" />
        ) : shownProductsFinal.length === 0 ? (
            <EmptyState
              icon={Package}
              title="No products found"
              description={
                hasFilters
                  ? "Try clearing search or filters to see more listings."
                  : "Products from verified sellers will show up here."
              }
              action={
                hasFilters ? (
                  <button type="button" className={btn("outline", "sm")} onClick={clearFilters}>
                    Clear filters
                  </button>
                ) : (
                  <button
                    type="button"
                    className={btn("market", "sm")}
                    onClick={() => openCreateSheet("product")}
                  >
                    Post a product
                  </button>
                )
              }
            />
          ) : (
            <div className="grid auto-rows-fr gap-3.5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {shownProductsFinal.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === "suppliers" ? (
        <>
          {/* THE DUPLICATION, NAMED.

              This tab and /directory list the same businesses with the same
              card, and users reasonably conclude one of them is redundant. It
              is not quite: the directory is strictly richer — a map with live
              pins, a For You view, and filters this tab does not carry. This
              is the shortcut; that is the full thing.

              Rather than let people discover that by accident, the tab says
              so and links across. If the two should be one page, that is a
              product decision to take deliberately, not by quietly deleting a
              tab somebody may be using. */}
          <Link
            href="/directory"
            className="mb-3.5 flex items-center gap-2.5 rounded-xl border border-line bg-card-2/50 px-3.5 py-2.5 transition hover:border-brand/30 hover:bg-card-2"
          >
            <MapIcon className="size-4 shrink-0 text-brand" />
            <span className="min-w-0 flex-1 text-[12.5px] leading-snug text-ink-2">
              <span className="font-bold text-ink">Browse the full directory</span> — map
              view, For You matches and more filters.
            </span>
            <ArrowRight className="size-3.5 shrink-0 text-ink-3" />
          </Link>
          {loading ? (
            <SkeletonGrid />
          ) : shownBusinessesFinal.length === 0 ? (
          <EmptyState
            icon={Truck}
            title="No suppliers found"
            description={
              hasFilters
                ? "Try clearing search or filters to see more listings."
                : "Verified businesses will appear as suppliers here."
            }
            action={
              hasFilters ? (
                <button type="button" className={btn("outline", "sm")} onClick={clearFilters}>
                  Clear filters
                </button>
              ) : undefined
            }
          />
          ) : (
            <div className="grid auto-rows-fr gap-3.5 sm:grid-cols-2">
              {shownBusinessesFinal.map((b) => (
                <BusinessCard key={b.id || b.slug || b.name} business={b} />
              ))}
            </div>
          )}
        </>
      ) : null}

      <AskAiPanel
        open={askOpen}
        onClose={() => setAskOpen(false)}
        surface="marketplace"
        initialQuery={query}
        matchCount={intent ? resultCount : null}
        onApply={setIntent}
      />

      {tab === "rfqs" ? (
        <div className="space-y-3.5">
          <div className="flex flex-col gap-3 rounded-2xl border border-market/25 bg-market/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold text-ink">Need something made or moved?</p>
              <p className="mt-0.5 text-[12px] leading-snug text-ink-2">
                Post one requirement — verified suppliers respond with quotes. No spam.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openComposer("requirement")}
              className={btn("market", "sm", "shrink-0")}
            >
              Post a requirement
            </button>
          </div>

          {loading ? (
            <SkeletonGrid className="2xl:grid-cols-3" />
          ) : shownRfqsFinal.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={q ? "No matching requirements" : "No open requirements"}
              description={
                q
                  ? "Try a different search term."
                  : "Post a requirement to get quotes from verified suppliers."
              }
              action={
                <button
                  type="button"
                  className={btn("market", "sm")}
                  onClick={() => openComposer("requirement")}
                >
                  Post a requirement
                </button>
              }
            />
          ) : (
            <div className="grid auto-rows-fr gap-3.5 sm:grid-cols-2 2xl:grid-cols-3">
              {/* Two up, three only when there is genuinely room.

                  An RFQ card carries a status, a category, a two-line title, a
                  poster row, three figure chips and two buttons. At four across
                  in this column each card is about 200px and every value in it
                  truncates. A grid showing twelve requirements none of which
                  can be read is worse than one showing six that can. Products
                  are image-led and take four happily; these cannot. */}
              {shownRfqsFinal.map((r) => (
                <RfqCard key={r.id} rfq={r} />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
