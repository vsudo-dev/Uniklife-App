"use client";

import { useState } from "react";
import { GitCompare, Sparkles, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import { EnquiryModal } from "@/components/actions/enquiry-modal";
import { createProductEnquiry, isRealId } from "@/lib/rfq";
import type { Product } from "@/lib/mock";
import { clearCompare, sendEnquiry, toast, useStore } from "@/lib/store";
import { useSurfaces } from "@/lib/surfaces";
import { cn } from "@/lib/utils";

/**
 * Quote action inside the compare table. Opens the same enquiry modal the
 * marketplace cards use — previously this fired a bare store action with no
 * quantity, no message and no persisted row.
 */
function QuoteCell({ product }: { product: Product }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)} className={btn("market", "sm")}>
        Quote
      </button>
      <EnquiryModal
        open={open}
        onClose={() => setOpen(false)}
        title={`Request a quote — ${product.title}`}
        target={`${product.seller} · ${product.city}`}
        cta="Request quote"
        quantityDefault={product.moq.replace("MOQ ", "")}
        onSubmit={({ quantity, message }) => {
          // `product.id` is the slug — the row id lives on dbId.
          if (!isRealId(product.dbId)) {
            sendEnquiry(product.seller);
            return;
          }
          void createProductEnquiry({ productId: product.dbId!, quantity, message }).then((r) => {
            if (r.error) return toast(r.error, "danger");
            sendEnquiry(product.seller);
            toast("Enquiry sent — the seller will reply in Messages", "success");
          });
        }}
      />
    </>
  );
}

export function CompareBar() {
  const ids = useStore((s) => s.compare);
  const storeProducts = useStore((s) => s.products);
  /* Mounted app-wide from AppOverlays, so it outlives any one page — without
     this it would keep offering product comparison on every screen after the
     products section was switched off. */
  const surfaces = useSurfaces();
  const [open, setOpen] = useState(false);

  const items = ids
    .map(
      (id) =>
        storeProducts.find((p) => p.id === id || p.dbId === id) ?? null,
    )
    .filter(Boolean) as Product[];
  if (items.length === 0 || !surfaces.products) return null;

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 lg:bottom-6">
        <div className="pointer-events-auto flex items-center gap-3 rounded-2xl border border-line bg-card px-3 py-2 shadow-lift">
          <div className="flex -space-x-2">
            {items.map((p) => {
              const cover = p.imageUrls?.[0];
              return cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={p.dbId || p.id}
                  src={cover}
                  alt=""
                  className="size-8 rounded-lg object-cover ring-2 ring-card"
                />
              ) : (
                <span
                  key={p.dbId || p.id}
                  className={cn(
                    "size-8 rounded-lg bg-gradient-to-br ring-2 ring-card",
                    p.grad,
                  )}
                />
              );
            })}
          </div>
          <span className="hidden text-xs font-semibold sm:block">{items.length} to compare</span>
          <button onClick={() => setOpen(true)} className={btn("primary", "sm")}>
            <GitCompare className="size-3.5" /> Compare
          </button>
          <button onClick={clearCompare} aria-label="Clear comparison" className="flex size-7 items-center justify-center rounded-full text-ink-2 hover:bg-card-2">
            <X className="size-4" />
          </button>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Compare products" sub={`${items.length} selected`} className="sm:max-w-3xl">
        <CompareTable items={items} />
      </Modal>
    </>
  );
}

function CompareTable({ items }: { items: Product[] }) {
  const rows: [string, (p: Product) => string][] = [
    // Separator matters: `${price}${unit}` ran together as "₹12,3661".
    ["Price", (p) => (p.unit ? `${p.price} · ${p.unit}` : p.price)],
    ["MOQ", (p) => p.moq.replace("MOQ ", "") || "—"],
    // Unrated products showed a misleading "0★"; blanks now read as "—".
    ["Rating", (p) => (p.rating > 0 ? `${p.rating}★` : "Not rated")],
    ["Response", (p) => p.response || "—"],
    ["Seller", (p) => p.seller || "—"],
    ["Location", (p) => p.city || "—"],
  ];
  const best = items.reduce((a, b) => (b.rating > a.rating ? b : a), items[0]);
  /* Only claim a winner when something actually separates them — with every
     product unrated the old copy asserted "best rating" over a field of 0s. */
  const hasRatings = items.some((p) => p.rating > 0);

  return (
    <div className="space-y-3">
      <div className="scroll-rail">
        <table className="w-full text-left text-xs">
          <thead>
            <tr>
              <th className="p-2" />
              {items.map((p) => (
                <th key={p.id} className="min-w-28 p-2 align-bottom">
                  <span className={cn("mb-1.5 block h-12 rounded-lg bg-gradient-to-br", p.grad)} />
                  <span className="line-clamp-2 font-bold">{p.title}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, fn]) => (
              <tr key={label} className="border-t border-line">
                <td className="p-2 font-semibold text-ink-3">{label}</td>
                {items.map((p) => (
                  <td
                    key={p.id}
                    className={cn(
                      "p-2 font-medium",
                      hasRatings && p.id === best.id && label === "Rating" && "text-success",
                    )}
                  >
                    {fn(p)}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="border-t border-line">
              <td className="p-2 font-semibold text-ink-3">Action</td>
              {items.map((p) => (
                <td key={p.id} className="p-2">
                  <QuoteCell product={p} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="card border-ai/20 bg-gradient-to-br from-ai/10 via-transparent to-brand/10 p-3">
        <p className="flex items-start gap-1.5 text-xs leading-relaxed text-ink-2">
          <Sparkles className="mt-0.5 size-3.5 shrink-0 text-ai" />
          <span>
            {hasRatings ? (
              <>
                <span className="font-semibold text-ink">AI pick: {best.title}</span> — best rating
                and response time for the price in your shortlist.
              </>
            ) : (
              <>
                <span className="font-semibold text-ink">Nothing to separate these yet</span> — none
                of your shortlist has ratings or reviews. Compare price and MOQ, or request a quote
                from each seller.
              </>
            )}
          </span>
        </p>
      </div>
    </div>
  );
}
