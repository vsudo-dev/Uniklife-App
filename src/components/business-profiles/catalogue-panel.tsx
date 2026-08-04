"use client";

/**
 * Workspace → Catalogue / Products / Services.
 *
 * One panel, three lenses (`kind` prop): the combined catalogue, products only,
 * or services only. Products and services render differently because they ARE
 * different — a product shows unit/MOQ pricing, a service shows its engagement
 * model, turnaround, delivery mode and deliverables.
 *
 * Listings are loaded by business_id (the old panel matched on seller *name*,
 * which broke on rename or duplicate names).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Briefcase, Loader2, Package, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentTabs } from "@/components/ui/tabs";
import { SkeletonGrid } from "@/components/ui/skeleton";
import { StatTile } from "@/components/ui/stat-tile";
import { ProductModal } from "@/components/business-profiles/product-modal";
import { ServiceModal } from "@/components/business-profiles/service-modal";
import { confirmDialog } from "@/lib/confirm";
import {
  DELIVERY_LABEL,
  MAX_FEATURED_PRODUCTS,
  PRICING_LABEL,
  deleteListing,
  loadListings,
  priceLabel,
  setListingActive,
  setProductFeatured,
  sortListingsFeaturedFirst,
  type Listing,
  type ListingKind,
} from "@/lib/catalogue";
import type { MyBusiness } from "@/lib/business-profiles";
import { toast } from "@/lib/store";
import { useSurfaces } from "@/lib/surfaces";
import { cn } from "@/lib/utils";

export function CataloguePanel({
  business,
  kind,
}: {
  business: MyBusiness;
  /** undefined = combined catalogue */
  kind?: ListingKind;
}) {
  const [rows, setRows] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | ListingKind>(kind ?? "all");
  const [editing, setEditing] = useState<Listing | null>(null);
  const [creatingService, setCreatingService] = useState(false);
  const [creatingProduct, setCreatingProduct] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const hasLoaded = useRef(false);

  /**
   * Two different switches, and they do different jobs here.
   *
   * `productCreate` removes the ways to add a product — existing listings stay
   * readable and editable, so a seller is never left with a catalogue they
   * cannot manage. `products` removes the product listings from this panel
   * altogether, because the combined Catalogue and the Services tab both reach
   * this component and neither is gated by its route.
   */
  const surfaces = useSurfaces();
  const canAddProduct = surfaces.productCreate;
  const showProducts = surfaces.products;

  const load = useCallback(async () => {
    if (!business.id) {
      setLoading(false);
      return;
    }
    // Only block UI on first load — keep previous rows visible when refreshing
    if (!hasLoaded.current) setLoading(true);
    try {
      setRows(await loadListings(business.id));
      hasLoaded.current = true;
    } finally {
      setLoading(false);
    }
  }, [business.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    setFilter(kind ?? "all");
  }, [kind]);

  const counts = useMemo(
    () => ({
      all: rows.length,
      product: showProducts ? rows.filter((r) => r.kind === "product").length : 0,
      service: rows.filter((r) => r.kind === "service").length,
      live: rows.filter((r) => r.active).length,
    }),
    [rows, showProducts],
  );

  /**
   * With the products section off, this panel is a services panel.
   *
   * The Products tab is gated, but the combined Catalogue and the Services tab
   * reach the same component — so filtering has to happen on the rows, not only
   * on the route. Product listings are not deleted, just not shown here while
   * the section is off.
   */
  const shown = useMemo(() => {
    let base = filter === "all" ? rows : rows.filter((r) => r.kind === filter);
    if (!showProducts) base = base.filter((r) => r.kind !== "product");
    return sortListingsFeaturedFirst(base);
  }, [rows, filter, showProducts]);
  const featuredCount = useMemo(
    () => rows.filter((r) => r.kind === "product" && r.featured).length,
    [rows],
  );
  const isServiceView = kind === "service";

  const title = isServiceView ? "Services" : kind === "product" ? "Products" : "Catalogue";
  const sub = isServiceView
    ? "What you do for clients — priced by engagement, not by unit"
    : kind === "product"
      ? `Physical goods · feature up to ${MAX_FEATURED_PRODUCTS} to pin on your profiles`
      : `Everything you sell — feature up to ${MAX_FEATURED_PRODUCTS} products on profiles`;

  async function remove(l: Listing) {
    const ok = await confirmDialog({
      title: `Delete “${l.title}”?`,
      description: "This removes it from your catalogue, marketplace and public page.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(l.id);
    const { error } = await deleteListing(l.id);
    setBusyId(null);
    if (error) return toast(error, "danger");
    toast("Deleted", "success");
    void load();
  }

  async function toggle(l: Listing) {
    setBusyId(l.id);
    const { error } = await setListingActive(l.id, !l.active);
    setBusyId(null);
    if (error) return toast(error, "danger");
    void load();
  }

  async function toggleFeatured(l: Listing) {
    if (l.kind !== "product") return;
    const next = !l.featured;
    if (next && featuredCount >= MAX_FEATURED_PRODUCTS && !l.featured) {
      toast(
        `You can feature at most ${MAX_FEATURED_PRODUCTS} products. Unfeature another first.`,
        "info",
      );
      return;
    }
    setBusyId(l.id);
    const { error } = await setProductFeatured(l.id, next, business.id);
    setBusyId(null);
    if (error) return toast(error, "danger");
    toast(
      next
        ? "Featured — shows on top of your business & profile"
        : "Removed from featured",
      next ? "success" : "info",
    );
    void load();
    void import("@/lib/supabase/live").then((m) => m.refetchNow());
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-extrabold tracking-tight">{title}</h2>
          <p className="text-[12px] text-ink-3">{sub}</p>
        </div>
        {isServiceView ? (
          <button type="button" className={btn("market", "sm")} onClick={() => setCreatingService(true)}>
            <Plus className="size-3.5" /> Add service
          </button>
        ) : (
          <div className="flex gap-1.5">
            {!kind && (
              <button
                type="button"
                className={btn("outline", "sm")}
                onClick={() => setCreatingService(true)}
              >
                <Briefcase className="size-3.5" /> Add service
              </button>
            )}
            {canAddProduct && (
              <button
                type="button"
                className={btn("market", "sm")}
                onClick={() => setCreatingProduct(true)}
              >
                <Plus className="size-3.5" /> Add product
              </button>
            )}
          </div>
        )}
      </div>

      {/* Mix at a glance — only on the combined view */}
      {!kind && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="card p-3"><StatTile value={counts.all} label="Listings" /></div>
          <div className="card p-3"><StatTile value={counts.product} label="Products" /></div>
          <div className="card p-3"><StatTile value={counts.service} label="Services" /></div>
          <div className="card p-3"><StatTile value={counts.live} label="Live" /></div>
        </div>
      )}

      {!kind && rows.length > 0 && (
        <SegmentTabs
          items={[
            { id: "all", label: "All", badge: counts.all || undefined },
            { id: "product", label: "Products", badge: counts.product || undefined },
            { id: "service", label: "Services", badge: counts.service || undefined },
          ]}
          value={filter}
          onChange={(v) => setFilter(v as "all" | ListingKind)}
        />
      )}

      {loading ? (
        /* Listing-shaped placeholders below the already-rendered stat tiles —
           the centred spinner guaranteed a layout shift when rows arrived. */
        <SkeletonGrid className="sm:grid-cols-2" count={4} />
      ) : shown.length === 0 ? (
        <EmptyState
          icon={isServiceView ? Briefcase : Package}
          title={isServiceView ? "No services listed" : "Nothing listed yet"}
          description={
            isServiceView
              ? "Publish what you do — consulting, installation, design, maintenance. Buyers can enquire and request a quote."
              : canAddProduct
                ? "Add products and services — they appear in the marketplace and on your public business page."
                : "Publish the services you offer — they appear on your public business page."
          }
          action={
            /* With product posting off, the combined view still has services to
               offer; only the product-only view is left with nothing to add. */
            isServiceView || !canAddProduct ? (
              kind === "product" ? null : (
                <button
                  type="button"
                  className={btn("market", "sm")}
                  onClick={() => setCreatingService(true)}
                >
                  <Plus className="size-3.5" /> Add first service
                </button>
              )
            ) : (
              <button
                type="button"
                className={btn("market", "sm")}
                onClick={() => setCreatingProduct(true)}
              >
                <Plus className="size-3.5" /> Add listing
              </button>
            )
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((l) => {
            const cover = l.media?.find((m) => m.url)?.url;
            return (
            <div key={l.id} className={cn("card overflow-hidden p-0", !l.active && "opacity-60")}>
              {cover ? (
                <div className="relative h-28 w-full bg-card-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={cover} alt="" className="size-full object-cover" />
                  {l.media && l.media.length > 1 && (
                    <span className="absolute right-2 bottom-2 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {l.media.length} photos
                    </span>
                  )}
                </div>
              ) : null}
              <div className="p-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Chip
                      className={cn(
                        "font-semibold",
                        l.kind === "service"
                          ? "bg-brand/10 text-brand"
                          : "bg-market/10 text-market",
                      )}
                    >
                      {l.kind === "service" ? (
                        <Briefcase className="size-3" />
                      ) : (
                        <Package className="size-3" />
                      )}
                      {l.kind === "service" ? "Service" : "Product"}
                    </Chip>
                    {l.kind === "product" && l.featured && (
                      <Chip className="bg-gold/15 font-semibold text-gold">
                        <Star className="size-3 fill-current" /> Featured
                      </Chip>
                    )}
                    {!l.active && (
                      <Chip className="bg-card-2 font-semibold text-ink-3">Hidden</Chip>
                    )}
                  </div>
                  <p className="mt-1.5 truncate text-[13.5px] font-bold">{l.title}</p>
                  {l.description && (
                    <p className="mt-0.5 line-clamp-2 text-[12px] leading-relaxed text-ink-3">
                      {l.description}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-[14px] font-extrabold tracking-tight">
                  {priceLabel(l)}
                </span>
              </div>

              {/* Kind-specific detail — this is what makes them different */}
              <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-2.5 text-[11.5px] text-ink-3">
                {l.kind === "service" ? (
                  <>
                    {l.pricingModel && <span>{PRICING_LABEL[l.pricingModel]}</span>}
                    {l.duration && <span>Turnaround {l.duration}</span>}
                    {l.deliveryMode && <span>{DELIVERY_LABEL[l.deliveryMode]}</span>}
                    {l.serviceArea && <span>{l.serviceArea}</span>}
                  </>
                ) : (
                  <>
                    {l.unit && <span>Unit {l.unit}</span>}
                    {l.moq && <span>MOQ {l.moq}</span>}
                  </>
                )}
              </div>

              {l.kind === "service" && l.deliverables.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {l.deliverables.slice(0, 4).map((d) => (
                    <span
                      key={d}
                      className="rounded-full bg-card-2 px-2 py-0.5 text-[11px] font-medium text-ink-2"
                    >
                      {d}
                    </span>
                  ))}
                </div>
              )}

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={busyId === l.id}
                  onClick={() => void toggle(l)}
                  className={btn("outline", "sm", "flex-1")}
                >
                  {l.active ? "Hide" : "Publish"}
                </button>
                {l.kind === "product" && (
                  <button
                    type="button"
                    disabled={busyId === l.id}
                    onClick={() => void toggleFeatured(l)}
                    className={cn(
                      btn("soft", "sm"),
                      l.featured && "bg-gold/15 text-gold hover:bg-gold/20",
                    )}
                    aria-label={l.featured ? "Unfeature product" : "Feature product"}
                    title={
                      l.featured
                        ? "Remove from featured"
                        : `Feature on profiles (max ${MAX_FEATURED_PRODUCTS})`
                    }
                  >
                    <Star
                      className={cn("size-3.5", l.featured && "fill-current")}
                    />
                    <span className="hidden sm:inline">
                      {l.featured ? "Featured" : "Feature"}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditing(l)}
                  className={btn("soft", "sm")}
                  aria-label={l.kind === "service" ? "Edit service" : "Edit product"}
                >
                  <Pencil className="size-3.5" />
                  <span className="hidden sm:inline">Edit</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === l.id}
                  onClick={() => void remove(l)}
                  className={btn("ghost", "sm")}
                  aria-label="Delete listing"
                >
                  <Trash2 className="size-3.5 text-danger" />
                </button>
              </div>
              </div>
            </div>
            );
          })}
        </div>
      )}

      <ServiceModal
        open={creatingService || (!!editing && editing.kind === "service")}
        onClose={() => {
          setCreatingService(false);
          if (editing?.kind === "service") setEditing(null);
        }}
        businessId={business.id}
        service={editing?.kind === "service" ? editing : null}
        onSaved={() => {
          void load();
          void import("@/lib/supabase/live").then((m) => m.refetchNow());
        }}
      />

      <ProductModal
        open={creatingProduct || (!!editing && editing.kind === "product")}
        onClose={() => {
          setCreatingProduct(false);
          if (editing?.kind === "product") setEditing(null);
        }}
        businessId={business.id}
        product={editing?.kind === "product" ? editing : null}
        onSaved={() => {
          void load();
          void import("@/lib/supabase/live").then((m) => m.refetchNow());
        }}
      />
    </div>
  );
}
