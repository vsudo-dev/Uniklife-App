"use client";

/**
 * A business's catalogue, the way a WhatsApp Business catalogue reads.
 *
 * Deliberately almost nothing: a photograph and a name. No price, no rating,
 * no "Enquire" or "Message" button, no share, no compare. Those all belonged to
 * the marketplace, which is gone (0151) — and a shopfront that ends every tile
 * in a call to action is a storefront trying to sell you something, not a
 * catalogue you browse.
 *
 * Tapping an item opens its photographs, because an item can carry up to four
 * and the tile only shows one. That is the single interaction on this screen.
 */

import { useEffect, useState } from "react";
import { ImageIcon, X } from "@/components/ui/icons";
import { fetchCatalogue, groupCatalogue, type CatalogueItem } from "@/lib/catalogue";
import { cn } from "@/lib/utils";

export function BusinessCatalogue({ businessId }: { businessId: string }) {
  const [state, setState] = useState<{
    loading: boolean;
    groups: ReturnType<typeof groupCatalogue>;
  }>({ loading: true, groups: [] });
  const [open, setOpen] = useState<CatalogueItem | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const { categories, items } = await fetchCatalogue(businessId);
      if (!alive) return;
      setState({ loading: false, groups: groupCatalogue(categories, items) });
    })();
    return () => {
      alive = false;
    };
  }, [businessId]);

  if (state.loading) return <p className="text-[13px] text-ink-3">Loading…</p>;

  const total = state.groups.reduce((n, g) => n + g.items.length, 0);
  if (total === 0) {
    return (
      <div className="rounded-2xl border border-line bg-card-2/40 p-6 text-center">
        <ImageIcon className="mx-auto size-5 text-ink-3" />
        <p className="mt-2 text-[13px] text-ink-2">Nothing in the catalogue yet.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {state.groups.map((g) => (
        <section key={g.category?.id ?? "loose"}>
          {/* An unsectioned group gets no heading rather than an invented one:
              a shop with six items and no sections should read as six items. */}
          {g.category && (
            <h3 className="mb-2 text-[13px] font-bold tracking-tight text-ink">
              {g.category.name}
            </h3>
          )}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {g.items.map((it) => (
              <button
                key={it.id}
                type="button"
                onClick={() => setOpen(it)}
                className="overflow-hidden rounded-xl border border-line bg-card text-left transition hover:border-line-strong"
              >
                <div className="aspect-square bg-card-2">
                  {it.images[0] ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={it.images[0]}
                      alt={it.name}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="grid size-full place-items-center">
                      <ImageIcon className="size-5 text-ink-3" />
                    </div>
                  )}
                </div>
                <p className="truncate px-2.5 py-2 text-[12.5px] font-semibold text-ink">
                  {it.name}
                </p>
              </button>
            ))}
          </div>
        </section>
      ))}

      {open && <ItemViewer item={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function ItemViewer({ item, onClose }: { item: CatalogueItem; onClose: () => void }) {
  const [i, setI] = useState(0);
  const images = item.images.length ? item.images : [""];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((p) => (p + 1) % images.length);
      if (e.key === "ArrowLeft") setI((p) => (p - 1 + images.length) % images.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [images.length, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-ink/70 p-4"
      onClick={onClose}
      role="dialog"
      aria-label={item.name}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl bg-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative aspect-square bg-card-2">
          {images[i] ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img src={images[i]} alt={item.name} className="size-full object-contain" />
          ) : (
            <div className="grid size-full place-items-center">
              <ImageIcon className="size-6 text-ink-3" />
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            className="absolute top-2 right-2 grid size-8 place-items-center rounded-full bg-ink/60 text-bg"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </div>

        {item.images.length > 1 && (
          <div className="flex justify-center gap-1.5 py-2">
            {item.images.map((_, k) => (
              <button
                key={k}
                type="button"
                onClick={() => setI(k)}
                aria-label={`Photo ${k + 1}`}
                className={cn(
                  "size-1.5 rounded-full transition",
                  k === i ? "bg-ink" : "bg-ink/25",
                )}
              />
            ))}
          </div>
        )}

        <p className="px-4 pb-4 text-[14px] font-semibold text-ink">{item.name}</p>
      </div>
    </div>
  );
}
