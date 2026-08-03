"use client";

import { useMemo, useState } from "react";
import {
  ClipboardList,
  Package,
  Search,
  Store,
  Truck,
  X,
} from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { BusinessCard, ProductCard, RfqCard } from "@/components/market/market-cards";
import { btn } from "@/components/ui/button";
import { openComposer, openCreateSheet, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Tab = "products" | "suppliers" | "rfqs";

const TABS = [
  { id: "products" as const, label: "Products", icon: Package },
  { id: "suppliers" as const, label: "Suppliers", icon: Truck },
  { id: "rfqs" as const, label: "RFQs", icon: ClipboardList },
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

const SUBTITLE: Record<Tab, string> = {
  products: "Browse catalogue — request quotes from verified sellers.",
  suppliers: "Find trusted suppliers by category, city and response time.",
  rfqs: "Open requirements — send quotes, win business.",
};

export function MarketplaceScreen() {
  const products = useStore((s) => s.products);
  const businesses = useStore((s) => s.businesses);
  const rfqs = useStore((s) => s.rfqs);
  const live = useStore((s) => s.live);

  const [tab, setTab] = useState<Tab>("products");
  const [query, setQuery] = useState("");
  const [productFilter, setProductFilter] = useState<string>("All");
  const [supplierFilter, setSupplierFilter] = useState<string>("All");

  const q = query.trim().toLowerCase();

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

  const activeFilter = tab === "products" ? productFilter : tab === "suppliers" ? supplierFilter : "All";
  const hasFilters = activeFilter !== "All" || query.trim().length > 0;

  function clearFilters() {
    setQuery("");
    setProductFilter("All");
    setSupplierFilter("All");
  }

  const resultCount =
    tab === "products"
      ? shownProducts.length
      : tab === "suppliers"
        ? shownBusinesses.length
        : shownRfqs.length;

  const resultLabel =
    tab === "products"
      ? `product${resultCount === 1 ? "" : "s"}`
      : tab === "suppliers"
        ? `supplier${resultCount === 1 ? "" : "s"}`
        : `RFQ${resultCount === 1 ? "" : "s"}`;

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

      {/* ── Search + filters ───────────────────────────────────── */}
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
              "focus:border-market/40 focus:ring-4 focus:ring-market/10",
            )}
            placeholder={
              tab === "products"
                ? "Search products, sellers or cities…"
                : tab === "suppliers"
                  ? "Search suppliers by name, category or city…"
                  : "Search requirements by title or city…"
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search marketplace"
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

        {tab === "products" || tab === "suppliers" ? (
          <div className="flex flex-wrap items-center gap-2">
            {(tab === "products" ? PRODUCT_FILTERS : SUPPLIER_FILTERS).map((f) => {
              const active = (tab === "products" ? productFilter : supplierFilter) === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() =>
                    tab === "products" ? setProductFilter(f.id) : setSupplierFilter(f.id)
                  }
                  className={cn(
                    "inline-flex h-8 items-center rounded-full border px-3 text-[12px] font-bold transition",
                    active
                      ? "border-market bg-market text-white shadow-sm"
                      : "border-line bg-bg text-ink-2 hover:border-line-strong hover:bg-card-2 hover:text-ink",
                  )}
                >
                  {f.label}
                </button>
              );
            })}
            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="ml-auto inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-bold text-ink-3 transition hover:text-ink"
              >
                <X className="size-3" /> Clear
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
          <p className="text-[12px] font-semibold text-ink-2">
            <span className="tabular-nums text-ink">{resultCount}</span>
            {" · "}
            {resultLabel}
            {live ? (
              <span className="ml-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-success">
                <span className="size-1.5 rounded-full bg-success" /> Live
              </span>
            ) : null}
          </p>
          {/* A caption, not a CTA. This row sits directly on top of the prompt
              banner, so a "Post a requirement →" link here put the same action
              twice within about 60px of itself. The banner owns the action. */}
          <p className="text-[11px] font-medium text-ink-3">
            {tab === "rfqs"
              ? "Verified suppliers · no spam"
              : "Verified sellers · transparent quotes"}
          </p>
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

          {shownProducts.length === 0 ? (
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
              {shownProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      ) : null}

      {tab === "suppliers" ? (
        shownBusinesses.length === 0 ? (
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
            {shownBusinesses.map((b) => (
              <BusinessCard key={b.id || b.slug || b.name} business={b} />
            ))}
          </div>
        )
      ) : null}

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

          {shownRfqs.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={q ? "No matching RFQs" : "No open requirements"}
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
              {shownRfqs.map((r) => (
                <RfqCard key={r.id} rfq={r} />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
