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
import { Briefcase, Loader2, Package, Pencil, Plus, Trash2 } from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SegmentTabs } from "@/components/ui/tabs";
import { StatTile } from "@/components/ui/stat-tile";
import { ServiceModal } from "@/components/business-profiles/service-modal";
import { confirmDialog } from "@/lib/confirm";
import {
  DELIVERY_LABEL,
  PRICING_LABEL,
  deleteListing,
  loadListings,
  priceLabel,
  setListingActive,
  type Listing,
  type ListingKind,
} from "@/lib/catalogue";
import type { MyBusiness } from "@/lib/business-profiles";
import { openComposer, toast } from "@/lib/store";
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
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const hasLoaded = useRef(false);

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
      product: rows.filter((r) => r.kind === "product").length,
      service: rows.filter((r) => r.kind === "service").length,
      live: rows.filter((r) => r.active).length,
    }),
    [rows],
  );

  const shown = filter === "all" ? rows : rows.filter((r) => r.kind === filter);
  const isServiceView = kind === "service";

  const title = isServiceView ? "Services" : kind === "product" ? "Products" : "Catalogue";
  const sub = isServiceView
    ? "What you do for clients — priced by engagement, not by unit"
    : kind === "product"
      ? "Physical goods with unit pricing and MOQ"
      : "Everything you sell — products and services";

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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-extrabold tracking-tight">{title}</h2>
          <p className="text-[12px] text-ink-3">{sub}</p>
        </div>
        {isServiceView ? (
          <button type="button" className={btn("market", "sm")} onClick={() => setCreating(true)}>
            <Plus className="size-3.5" /> Add service
          </button>
        ) : (
          <div className="flex gap-1.5">
            {!kind && (
              <button type="button" className={btn("outline", "sm")} onClick={() => setCreating(true)}>
                <Briefcase className="size-3.5" /> Add service
              </button>
            )}
            <button
              type="button"
              className={btn("market", "sm")}
              onClick={() => openComposer("product")}
            >
              <Plus className="size-3.5" /> Add product
            </button>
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
        <div className="flex items-center justify-center gap-2 py-10 text-ink-3">
          <Loader2 className="size-4 animate-spin" />
          <span className="text-[13px]">Loading…</span>
        </div>
      ) : shown.length === 0 ? (
        <EmptyState
          icon={isServiceView ? Briefcase : Package}
          title={isServiceView ? "No services listed" : "Nothing listed yet"}
          description={
            isServiceView
              ? "Publish what you do — consulting, installation, design, maintenance. Buyers can enquire and request a quote."
              : "Add products and services — they appear in the marketplace and on your public business page."
          }
          action={
            <button
              type="button"
              className={btn("market", "sm")}
              onClick={() => (isServiceView ? setCreating(true) : openComposer("product"))}
            >
              <Plus className="size-3.5" /> {isServiceView ? "Add first service" : "Add listing"}
            </button>
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {shown.map((l) => (
            <div key={l.id} className={cn("card p-3.5", !l.active && "opacity-60")}>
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

              <div className="mt-2.5 flex gap-1.5">
                <button
                  type="button"
                  disabled={busyId === l.id}
                  onClick={() => void toggle(l)}
                  className={btn("outline", "sm", "flex-1")}
                >
                  {l.active ? "Hide" : "Publish"}
                </button>
                {l.kind === "service" && (
                  <button
                    type="button"
                    onClick={() => setEditing(l)}
                    className={btn("soft", "sm")}
                    aria-label="Edit service"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                )}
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
          ))}
        </div>
      )}

      <ServiceModal
        open={creating || !!editing}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
        businessId={business.id}
        service={editing}
        onSaved={() => void load()}
      />
    </div>
  );
}
