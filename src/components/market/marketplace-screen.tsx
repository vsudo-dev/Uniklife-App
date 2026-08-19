"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useVoiceInput } from "@/lib/use-voice-input";
import {
  ArrowRight,
  Check,
  ChevronDown,
  ClipboardList,
  LayoutGrid,
  List,
  Map as MapIcon,
  MapPin,
  Mic,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Store,
  Truck,
  X,
} from "lucide-react";
import { AskAiPanel, type AiMatch } from "@/components/market/ask-ai-panel";
import { SearchSuggest } from "@/components/market/search-suggest";
import {
  formatRupees,
  matchesIntent,
  parseMarketIntent,
  type IntentFields,
  type MarketIntent,
} from "@/lib/market-intent";
import { canQuoteRfq, daysUntilClose, formatIndianBudget } from "@/lib/marketplace-rfq";
import { slugify } from "@/lib/entities";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonGrid } from "@/components/ui/skeleton";
import { BusinessCard, ProductCard, RfqCard } from "@/components/market/market-cards";
import { btn } from "@/components/ui/button";
import { openComposer, openCreateSheet, useStore } from "@/lib/store";
import { useSurfaces } from "@/lib/surfaces";
import { cn } from "@/lib/utils";

type Tab = "products" | "suppliers" | "rfqs";
type ResultView = "grid" | "list";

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
  { id: "products" as const, label: "Products", icon: Package, gate: "products" as const },
  { id: "suppliers" as const, label: "Suppliers", icon: Truck },
  { id: "rfqs" as const, label: "Requirements", icon: ClipboardList, gate: "requirements" as const },
];

/**
 * Every filter says what it does, in the row where it is chosen.
 *
 * "Top rated", "Fast reply", "Verified" are the shorthand of someone who
 * already knows the platform. To an owner opening this the first time they are
 * guesses — verified by whom, rated by what — and a filter you have to try in
 * order to understand is a filter you press once and never again.
 *
 * The hint is one line, states the actual rule, and is not marketing. Where the
 * rule has a number in it, the number is in the hint: "4 stars and up" is
 * checkable, "highly rated" is a claim.
 */
type Filter = { id: string; label: string; hint: string };

const PRODUCT_FILTERS: readonly Filter[] = [
  { id: "All", label: "Everything", hint: "Every product listed" },
  { id: "Top rated", label: "Top rated", hint: "Sellers rated 4 stars and up" },
  { id: "Fast reply", label: "Replies fast", hint: "Usually answers within a day" },
];

const SUPPLIER_FILTERS: readonly Filter[] = [
  { id: "All", label: "Everything", hint: "Every supplier listed" },
  { id: "Verified", label: "GST verified", hint: "GST number on record" },
  { id: "Top rated", label: "Top rated", hint: "4 stars and up, with reviews" },
  { id: "Exporters", label: "Exporters", hint: "Ships outside India" },
];

/**
 * Requirements had no filters at all — only the city toggle, on a tab where
 * "which of these can I still quote on" is the whole question. Twenty-four rows
 * with no way to narrow them is a list, not a marketplace.
 */
const RFQ_FILTERS: readonly Filter[] = [
  { id: "All", label: "Everything", hint: "Every requirement posted" },
  { id: "Open", label: "Open for quotes", hint: "Still accepting, not closed" },
  { id: "No quotes", label: "No quotes yet", hint: "Nobody has replied — be first" },
  { id: "Closing soon", label: "Closing soon", hint: "A week or less left" },
];

const FILTERS_FOR: Record<Tab, readonly Filter[]> = {
  products: PRODUCT_FILTERS,
  suppliers: SUPPLIER_FILTERS,
  rfqs: RFQ_FILTERS,
};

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

  /**
   * A tab an admin has switched off is not a tab, and a URL pointing at one has
   * to land somewhere real rather than on an empty list. Suppliers has no
   * switch, so there is always at least one tab left to fall back to.
   */
  const surfaces = useSurfaces();
  const tabs = useMemo(() => TABS.filter((t) => !t.gate || surfaces[t.gate]), [surfaces]);
  const asked: Tab = tabParam === "suppliers" || tabParam === "rfqs" ? tabParam : "products";
  const tab: Tab = tabs.some((t) => t.id === asked) ? asked : (tabs[0]?.id ?? "suppliers");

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
    /* An old link into a switched-off composer: swallow the param rather than
       opening a sheet whose submit would be refused. */
    if (!surfaces.requirements) return;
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
  }, [postParam, signedIn, searchParams, pathname, router, surfaces.requirements]);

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
  const [rfqFilter, setRfqFilter] = useState<string>("All");
  /** Grid is default for browsing; list for side-by-side price / MOQ compare. */
  const [productView, setProductView] = useState<ResultView>("grid");
  const [rfqView, setRfqView] = useState<ResultView>("grid");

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
    return rfqs.filter((r) => {
      const matchesQuery =
        !q ||
        r.title.toLowerCase().includes(q) ||
        (r.category || "").toLowerCase().includes(q) ||
        (r.city || "").toLowerCase().includes(q);
      if (!matchesQuery) return false;

      if (rfqFilter === "Open") return canQuoteRfq(r);
      /* Still-open is part of "no quotes yet": inviting somebody to be the
         first to reply to a requirement that shut in March is worse than not
         offering the filter. */
      if (rfqFilter === "No quotes") return r.quotes === 0 && canQuoteRfq(r);
      if (rfqFilter === "Closing soon") {
        const days = daysUntilClose(r.closesAt);
        return canQuoteRfq(r) && days !== null && days <= 7;
      }
      return true;
    });
  }, [rfqs, q, rfqFilter]);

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
  function applyIntent<T>(list: T[], get: (item: T) => IntentFields) {
    if (!intent) return list;
    /* The rule itself lives in lib/market-intent, because the Ask AI dialog now
       lists the very rows this count describes. Two copies of "does this match"
       would eventually disagree, and they would disagree in front of a reader
       being asked to trust the number. */
    return list.filter((item) => matchesIntent(intent, get(item)));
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

  const activeFilter =
    tab === "products" ? productFilter : tab === "suppliers" ? supplierFilter : rfqFilter;
  /* The chip shows the chosen option's own words, so the row reads
     "Show · No quotes yet" rather than "Filters · 1". */
  const activeFilterLabel =
    FILTERS_FOR[tab].find((f) => f.id === activeFilter)?.label ?? "Everything";
  const hasFilters = activeFilter !== "All" || query.trim().length > 0;

  function clearFilters() {
    setQuery("");
    setProductFilter("All");
    setSupplierFilter("All");
    setRfqFilter("All");
  }

  const resultCount =
    tab === "products"
      ? shownProductsFinal.length
      : tab === "suppliers"
        ? shownBusinessesFinal.length
        : shownRfqsFinal.length;

  /**
   * The first few results, in the shape the assistant can link to.
   *
   * Taken from the list the grid is about to render, not recomputed — the
   * dialog reports a count and then shows the rows behind it, and those two
   * have to come from the same place or the reader catches the product
   * contradicting itself.
   */
  const aiMatches: AiMatch[] =
    tab === "products"
      ? shownProductsFinal.slice(0, 4).map((p) => ({
          key: `p-${p.dbId || p.id}`,
          href: `/product/${encodeURIComponent(p.slug || p.dbId || p.id)}`,
          kind: "product" as const,
          title: p.title,
          figure: p.price,
          meta: [p.seller, p.city].filter(Boolean).join(" · "),
          verified: p.sellerVerified,
        }))
      : tab === "suppliers"
        ? shownBusinessesFinal.slice(0, 4).map((b) => ({
            key: `b-${b.id || b.slug || b.name}`,
            href: `/business/${b.slug || slugify(b.name)}`,
            kind: "supplier" as const,
            title: b.name,
            meta: [b.category, b.city].filter(Boolean).join(" · "),
            verified: b.gst || b.verified,
          }))
        : shownRfqsFinal.slice(0, 4).map((r) => ({
            key: `r-${r.id}`,
            href: `/rfq/${encodeURIComponent(r.id)}`,
            kind: "rfq" as const,
            title: r.title,
            figure: formatIndianBudget(r.budget),
            meta: [r.category, r.city].filter(Boolean).join(" · "),
          }));

  const resultLabelSingular =
    tab === "products" ? "product" : tab === "suppliers" ? "supplier" : "requirement";
  const resultLabel = `${resultLabelSingular}${resultCount === 1 ? "" : "s"}`;

  return (
    <div className="ub-marketplace mx-auto max-w-5xl space-y-4 sm:space-y-5">
      {/* ── Header ───────────────────────────────────────────────
          ── WHY THIS SHRANK ──────────────────────────────────────────────
          Three stacked surfaces stood between opening this page and seeing a
          single listing: a hero card, a toolbar card, and a section heading —
          about 470px of chrome on a 940px screen, so half the viewport was the
          page introducing itself. Worse, they repeated: the tab said
          "Products 2", the toolbar said "2 · products", the section head said
          "2 results". Three counts of the same two things.

          What went: the "B2B MARKETPLACE" eyebrow (the H1 under it and the nav
          item beside it both already say so), the display-sized title, the
          boxed segmented control, and the section heading entirely.

          Tabs are underlined rather than filled. A filled orange pill is the
          same treatment as the primary button next to it, which made
          navigation and action compete for the one thing the eye should land
          on; an underline is unmistakably "where am I" and costs a third of
          the height. */}
      <div className="ub-market-command rounded-2xl border border-line bg-card shadow-soft">
      <header className="ub-market-hero relative overflow-hidden">
        <div className="ub-market-hero-glow pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative px-4 pt-4 sm:px-5 sm:pt-4.5">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-market/15 text-market ring-1 ring-market/20">
              <Store className="size-[1.05rem]" strokeWidth={2.1} />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="text-[1.15rem] leading-tight font-extrabold tracking-tight text-ink sm:text-[1.25rem]">
                Marketplace
              </h1>
              <p className="mt-0.5 truncate text-[12px] leading-snug text-ink-3">
                {SUBTITLE[tab]}
              </p>
            </div>

            {/* Primary action follows the active tab — one decision, not three
                competing CTAs. It disappears entirely rather than offering an
                action the platform has switched off; on Suppliers and Products
                that action is listing a product, which ships disabled. */}
            {tab === "rfqs" ? (
              <button
                type="button"
                onClick={() => openComposer("requirement")}
                className={cn(btn("market", "sm"), "hidden shrink-0 sm:inline-flex")}
              >
                <Plus className="size-3.5" />
                Post requirement
              </button>
            ) : surfaces.productCreate ? (
              <button
                type="button"
                onClick={() => openCreateSheet("product")}
                className={cn(btn("market", "sm"), "hidden shrink-0 sm:inline-flex")}
              >
                <Plus className="size-3.5" />
                List a product
              </button>
            ) : null}
          </div>

          <div
            role="tablist"
            aria-label="Marketplace views"
            className="mt-3 flex gap-1 overflow-x-auto border-t border-line"
          >
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              const count =
                t.id === "products"
                  ? products.length
                  : t.id === "suppliers"
                    ? businesses.length
                    : rfqs.length;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "relative inline-flex min-h-10 shrink-0 items-center gap-1.5 px-2.5 text-[12px] font-semibold tracking-tight transition sm:px-3 sm:text-[13px]",
                    active ? "text-market" : "text-ink-3 hover:text-ink",
                  )}
                >
                  <Icon className="size-3.5 shrink-0" strokeWidth={2.2} />
                  {t.label}
                  {!loading && count > 0 ? (
                    <span
                      className={cn(
                        "rounded-md px-1.5 py-px text-[11px] font-extrabold tabular-nums",
                        active ? "bg-market/12 text-market" : "bg-card-2 text-ink-3",
                      )}
                    >
                      {count}
                    </span>
                  ) : null}
                  {active ? (
                    <span
                      className="absolute inset-x-1.5 bottom-0 h-[2.5px] rounded-t-full bg-market"
                      aria-hidden
                    />
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* ── Search + filters ─────────────────────────────────────
          One field (type / speak / ask), one locality pill, one Filters
          control. Sticky on phone so filters stay reachable while scrolling. */}
      {/* Solid surface — no backdrop-blur. Sticky glass + blur promotes a
          compositing layer that softens type and images under/through the
          toolbar on Chrome and mobile WebKit. Opaque card keeps it sharp. */}
      <section className="ub-market-toolbar sticky top-[var(--topbar-h,3.5rem)] z-20 space-y-2.5 border-t border-line px-4 py-3.5 sm:static sm:px-5 sm:py-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <input
            className={cn(
              "h-11 w-full rounded-xl border border-line bg-bg pl-10",
              "text-[14px] font-medium text-ink outline-none transition",
              "placeholder:text-ink-3 focus:border-market/45 focus:ring-4 focus:ring-market/12",
              voice.available ? "pr-[5.25rem]" : "pr-[3.25rem]",
            )}
            placeholder={
              tab === "products"
                ? "Search products, sellers or cities…"
                : tab === "suppliers"
                  ? "Search suppliers by name, category or city…"
                  : "Search requirements by title or city…"
            }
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

        {/**
         * Filters that read as settings, not as buttons.
         *
         * The old row was one pill saying "Everywhere" and one saying
         * "Filters · 1". Neither tells you the state you are in: "Everywhere"
         * could equally be the place you are looking or the place you are about
         * to look, and "· 1" names a count of hidden rules rather than the rule.
         *
         * Both now read `axis · value`. A field and a value is unmistakably a
         * setting, so "Place · Anywhere" cannot be misread as a command, and
         * "Show · Top rated" says what is on without opening anything.
         */}
        <div className="flex flex-wrap items-center gap-2">
          {myCity ? (
            <button
              type="button"
              onClick={() => setNearOnly((v) => !v)}
              aria-pressed={cityFilterOn}
              title={
                cityFilterOn
                  ? `Showing ${myCity} only — press to search everywhere`
                  : `Showing everywhere — press to narrow to ${myCity}`
              }
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold transition",
                /* Neutral on and neutral off. A solid amber chip carried the
                   same weight as the page's real call to action, and colour is
                   not what tells you this one is on — `Place · Hyderabad`
                   against `Place · Anywhere` already does, in words. */
                cityFilterOn
                  ? "border-line-strong bg-card-2 text-ink"
                  : "border-line bg-bg text-ink-2 hover:border-line-strong hover:bg-card-2 hover:text-ink",
              )}
            >
              <MapPin className="size-3.5" />
              <span className="font-semibold text-ink-3">Place ·</span>
              {cityFilterOn ? myCity : "Anywhere"}
            </button>
          ) : null}

          <div className="relative">
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-bold transition",
                activeFilter !== "All"
                  ? "border-line-strong bg-card-2 text-ink"
                  : "border-line bg-bg text-ink-2 hover:border-line-strong hover:bg-card-2 hover:text-ink",
              )}
            >
              <SlidersHorizontal className="size-3.5" />
              <span className="font-semibold text-ink-3">Show ·</span>
              {activeFilterLabel}
              <ChevronDown
                className={cn("size-3.5 transition", filtersOpen && "rotate-180")}
              />
            </button>

            {filtersOpen ? (
              <>
                <button
                  type="button"
                  aria-label="Close filters"
                  onClick={() => setFiltersOpen(false)}
                  className="fixed inset-0 z-30 cursor-default sm:bg-transparent"
                />
                <div
                  role="dialog"
                  aria-label="Filters"
                  className={cn(
                    "z-40 overflow-hidden border border-line bg-card shadow-lift",
                    "fixed inset-x-0 bottom-0 rounded-t-2xl",
                    "sm:absolute sm:inset-x-auto sm:top-10 sm:bottom-auto sm:left-0 sm:w-72 sm:rounded-xl",
                  )}
                >
                  <p className="border-b border-line px-4 py-2.5 text-[11px] font-extrabold tracking-wide text-ink-3 uppercase">
                    Show {tab === "products" ? "products" : tab === "suppliers" ? "suppliers" : "requirements"}
                  </p>
                  <div className="p-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] sm:pb-1.5">
                    {FILTERS_FOR[tab].map((f) => {
                      const active = activeFilter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            if (tab === "products") setProductFilter(f.id);
                            else if (tab === "suppliers") setSupplierFilter(f.id);
                            else setRfqFilter(f.id);
                            setFiltersOpen(false);
                          }}
                          className={cn(
                            "flex w-full items-start gap-2 rounded-xl px-3 py-2.5 text-left transition",
                            active ? "bg-card-2" : "hover:bg-card-2/60",
                          )}
                        >
                          <Check
                            className={cn(
                              "mt-0.5 size-4 shrink-0",
                              active ? "text-ink" : "opacity-0",
                            )}
                          />
                          <span className="min-w-0">
                            <span
                              className={cn(
                                "block text-[13.5px] font-bold",
                                active ? "text-ink" : "text-ink-2",
                              )}
                            >
                              {f.label}
                            </span>
                            {/* The rule, not a tagline. */}
                            <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-3">
                              {f.hint}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            ) : null}
          </div>

          {intent ? (
            <button
              type="button"
              onClick={() => setIntent(null)}
              className="inline-flex h-8 items-center gap-1 rounded-full border border-line-strong bg-card-2 px-3 text-[12.5px] font-bold text-ink transition hover:bg-line/60"
            >
              <X className="size-3" /> Clear AI filter
            </button>
          ) : null}

          {/**
           * The count belongs on the filter row, not on a row of its own.
           *
           * It is the answer to the filters beside it — "Show · No quotes yet"
           * and "3 requirements" are one sentence, and a rule between them made
           * it two. The separate row also duplicated a section heading further
           * down that has since gone.
           */}
          <p className="ml-auto flex shrink-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-[12px] font-semibold text-ink-2">
            {loading ? (
              <span className="text-ink-3">Loading…</span>
            ) : (
              <>
                <span className="tabular-nums text-ink">{resultCount}</span>
                {resultLabel}
              </>
            )}
            {myCity && !loading ? (
              widened ? (
                <span className="text-[11px] font-medium text-ink-3">
                  · nothing in {myCity} yet, showing everywhere
                </span>
              ) : cityFilterOn ? (
                <span className="text-[11px] font-bold text-ink-2">· in {myCity}</span>
              ) : null
            ) : null}
            {!loading && live ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-success">
                <span className="size-1.5 animate-pulse rounded-full bg-success" />
                Live
              </span>
            ) : null}
            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 text-[12px] font-bold text-ink-3 transition hover:text-ink"
              >
                <X className="size-3" /> Clear
              </button>
            ) : null}
          </p>

          <div className="flex min-w-0 items-center gap-2">
            {(tab === "products" || tab === "rfqs") && !loading && resultCount > 0 ? (
              <div
                role="group"
                aria-label={tab === "rfqs" ? "Requirement layout" : "Product layout"}
                className="inline-flex h-10 items-center rounded-full border border-line bg-bg p-0.5"
              >
                {(
                  [
                    { id: "grid" as const, icon: LayoutGrid, label: "Grid view" },
                    { id: "list" as const, icon: List, label: "List view" },
                  ] as const
                ).map((v) => {
                  const Icon = v.icon;
                  const activeView = tab === "rfqs" ? rfqView : productView;
                  const on = activeView === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      aria-label={v.label}
                      aria-pressed={on}
                      onClick={() => (tab === "rfqs" ? setRfqView(v.id) : setProductView(v.id))}
                      className={cn(
                        "flex size-9 items-center justify-center rounded-full transition",
                        on ? "bg-card text-ink shadow-soft" : "text-ink-3 hover:text-ink",
                      )}
                    >
                      <Icon className="size-3.5" />
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>

      </section>
      </div>

      {/* ── Tab content ────────────────────────────────────────── */}
      {tab === "products" ? (
        <div id="ub-market-results" className="scroll-mt-20 space-y-3.5">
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
                ) : surfaces.productCreate ? (
                  <button
                    type="button"
                    className={btn("market", "sm")}
                    onClick={() => openCreateSheet("product")}
                  >
                    Post a product
                  </button>
                ) : (
                  /* An empty shelf with no way to stock it — the empty state
                     stops asking for something the platform will refuse. */
                  null
                )
              }
            />
          ) : productView === "list" ? (
            <div className="flex flex-col gap-3">
              {shownProductsFinal.map((p) => (
                <ProductCard key={p.id} product={p} variant="list" />
              ))}
            </div>
          ) : (
            <div className="ub-market-product-grid grid auto-rows-fr grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-3 2xl:grid-cols-4">
              {shownProductsFinal.map((p) => (
                <ProductCard key={p.id} product={p} variant="grid" />
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === "suppliers" ? (
        <div id="ub-market-results" className="scroll-mt-20 space-y-3.5">
          {/* Directory is the full thing; this tab is the trade shortcut. */}
          <Link
            href="/directory"
            className="group flex items-center gap-3 rounded-xl border border-line bg-card px-3.5 py-3 transition hover:border-brand/30 hover:bg-card-2"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand ring-1 ring-brand/15 transition group-hover:bg-brand/15">
              <MapIcon className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-bold tracking-tight text-ink">
                Browse the full directory
              </span>
              <span className="mt-0.5 block text-[12px] leading-snug text-ink-2">
                Map view, For You matches and richer filters.
              </span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-brand" />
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
            <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 sm:gap-3.5">
              {shownBusinessesFinal.map((b) => (
                <BusinessCard key={b.id || b.slug || b.name} business={b} />
              ))}
            </div>
          )}
        </div>
      ) : null}

      <AskAiPanel
        open={askOpen}
        onClose={() => setAskOpen(false)}
        surface="marketplace"
        initialQuery={query}
        matchCount={intent ? resultCount : null}
        matches={intent ? aiMatches : []}
        matchNoun={resultLabelSingular}
        onShowAll={() =>
          document
            .getElementById("ub-market-results")
            ?.scrollIntoView({ behavior: "smooth", block: "start" })
        }
        onApply={setIntent}
      />

      {tab === "rfqs" ? (
        <div id="ub-market-results" className="scroll-mt-20 space-y-3.5">
          {loading ? (
            <SkeletonGrid className="2xl:grid-cols-3" />
          ) : shownRfqsFinal.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={hasFilters ? "No matching requirements" : "No open requirements"}
              description={
                /* Name the filter that emptied it. "Try a different search
                   term" is unhelpful advice when what actually hid everything
                   was "Closing soon". */
                rfqFilter !== "All"
                  ? `Nothing here is ${activeFilterLabel.toLowerCase()}. Clear the filter to see the rest.`
                  : q
                    ? "Try a different search term."
                    : "Post a requirement to get quotes from verified suppliers."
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
                    onClick={() => openComposer("requirement")}
                  >
                    Post a requirement
                  </button>
                )
              }
            />
          ) : (
            <div
              className={cn(
                "ub-market-rfq-grid grid gap-3 sm:gap-3.5",
                rfqView === "grid" ? "auto-rows-fr" : "ub-market-rfq-list grid-cols-1",
              )}
            >
              {/* Two up, three only when there is room. RFQ cards carry too much
                  structured data to survive four columns without truncating. */}
              {shownRfqsFinal.map((r) => (
                <RfqCard key={r.id} rfq={r} variant={rfqView} />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}


