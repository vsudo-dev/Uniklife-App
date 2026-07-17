"use client";

import { useMemo, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { BusinessCard, ProductCard, RfqCard } from "@/components/market/market-cards";
import { openComposer, useStore } from "@/lib/store";

const FILTERS = ["All", "Verified only", "Nearby", "Exporters", "Trending"];

export function MarketplaceScreen() {
  const products = useStore((s) => s.products);
  const businesses = useStore((s) => s.businesses);
  const rfqs = useStore((s) => s.rfqs);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All");

  const q = query.trim().toLowerCase();

  const shownProducts = useMemo(
    () =>
      products.filter((p) => {
        const matchesQuery =
          !q ||
          p.title.toLowerCase().includes(q) ||
          p.seller.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q);
        return matchesQuery;
      }),
    [products, q],
  );

  const shownBusinesses = useMemo(
    () =>
      businesses.filter((b) => {
        const matchesQuery =
          !q ||
          b.name.toLowerCase().includes(q) ||
          b.category.toLowerCase().includes(q) ||
          b.city.toLowerCase().includes(q);
        const matchesFilter =
          filter === "All" ||
          (filter === "Exporters" && b.exporter) ||
          (filter === "Verified only" && b.gst) ||
          filter === "Nearby" ||
          filter === "Trending";
        return matchesQuery && matchesFilter;
      }),
    [q, filter, businesses],
  );

  return (
    <div className="space-y-5">
      {/* Trust before transactions. */}
      <div className="card relative overflow-hidden bg-gradient-to-br from-market/15 via-transparent to-gold/10 p-5 sm:p-6">
        <div className="absolute -top-10 -right-10 size-32 rounded-full bg-market/15 blur-3xl" aria-hidden />
        <div className="relative">
        <h1 className="page-title text-xl sm:text-2xl">Business Marketplace</h1>
        <p className="page-sub">
          Verified suppliers, transparent quotes, response times you can trust.
        </p>
        <div className="mt-4 flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3"
              aria-hidden
            />
            <input
              className="input input-search bg-card shadow-soft"
              placeholder="Search products, services or suppliers…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search marketplace"
            />
          </div>
          <button type="button" className={btn("soft", "md", "size-11 shrink-0 !rounded-xl !p-0 bg-card")} aria-label="Filters">
            <SlidersHorizontal className="size-4" />
          </button>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)}>
              <Chip
                className={
                  filter === f
                    ? "bg-market font-semibold text-white"
                    : "bg-card font-semibold text-ink-2 hover:text-ink"
                }
              >
                {f}
              </Chip>
            </button>
          ))}
        </div>
        </div>
      </div>

      <Tabs
        items={[
          {
            id: "products",
            label: "Products",
            badge: shownProducts.length,
            content:
              shownProducts.length === 0 ? (
                <EmptyState
                  title={`No matches for “${query}”`}
                  description="Try a different product, category or city."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {shownProducts.map((p) => (
                    <ProductCard key={p.id} product={p} />
                  ))}
                </div>
              ),
          },
          {
            id: "suppliers",
            label: "Suppliers",
            badge: shownBusinesses.length,
            content:
              shownBusinesses.length === 0 ? (
                <EmptyState
                  title={`No matches for “${query}”`}
                  description="Try a different product, category or city."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {shownBusinesses.map((b) => (
                    <BusinessCard key={b.id} business={b} />
                  ))}
                </div>
              ),
          },
          {
            id: "rfqs",
            label: "RFQs",
            badge: rfqs.length,
            content: (
              <div className="space-y-3">
                <div className="card border-market/25 bg-market/5 p-4">
                  <p className="text-sm font-bold">Need something made or moved?</p>
                  <p className="mt-0.5 text-xs text-ink-2">
                    Post one requirement — verified suppliers respond with quotes. No calls, no spam.
                  </p>
                  <button onClick={() => openComposer("requirement")} className={btn("market", "sm", "mt-3")}>
                    Post a requirement
                  </button>
                </div>
                {rfqs.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-line px-4 py-8 text-center text-[13px] text-ink-3">
                    No open requirements yet. Post one to get quotes from verified suppliers.
                  </p>
                ) : (
                  rfqs.map((r) => <RfqCard key={r.id} rfq={r} />)
                )}
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
