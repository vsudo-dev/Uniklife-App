"use client";

/**
 * "For You" — a proactive shortcut into the recommendations that already exist.
 *
 * ── ON THE NAME, WHICH IS THE WHOLE RISK HERE ─────────────────────────────
 * Not "Ask AI". There is already an Ask AI pill on the marketplace and
 * directory search bars, and it does the opposite job: you type a request and
 * it filters. This one is proactive — you press it and it shows you things,
 * with no text field at all.
 *
 * Two features sharing a name while behaving differently on the same screen is
 * precisely the confusion that made Suppliers-vs-Directory a problem. So this
 * is "For You", it sits somewhere else, it uses a different icon, and it opens
 * a popover rather than a drawer. A user should never have to work out which
 * one they just pressed.
 *
 * ── AND IT IS NOT A NEW BRAIN ─────────────────────────────────────────────
 * The matching comes from lib/suggestions, shared rather than reinvented. The
 * intelligence for this already existed inside Unik AI's Lead Generator; what
 * was missing was a way to reach it without typing. This is that shortcut, not
 * a third recommendation engine.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Compass, Package, ClipboardList, X } from "lucide-react";
import { useStore } from "@/lib/store";
import {
  hasOwnProducts,
  matchProfileFrom,
  suggestProducts,
  suggestRequirements,
  suggestionGap,
} from "@/lib/suggestions";
import { formatIndianBudget } from "@/lib/marketplace-rfq";
import { cn } from "@/lib/utils";

export function ForYouBubble() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  /**
   * A beat of "reading your account" before the list.
   *
   * The data is already in the store, so this could render instantly — but
   * appearing fully-formed the instant it is pressed reads as canned, and the
   * Lead Generator this shortcuts genuinely takes a moment. A short, honest
   * progress line sets the same expectation without pretending to work it is
   * not doing.
   */
  const [reading, setReading] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const authUser = useStore((s) => s.authUser);
  const userBusiness = useStore((s) => s.userBusiness);
  const profile = useStore((s) => s.userProfile);
  const products = useStore((s) => s.products);
  const rfqs = useStore((s) => s.rfqs);

  useEffect(() => {
    if (!open) return;
    setReading(true);
    const id = setTimeout(() => setReading(false), 700);
    return () => clearTimeout(id);
  }, [open]);

  /* Click-away and Escape, like every other transient surface here. */
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  /* Same places the AI bubble stays out of, plus signed-out: suggestions
     without an account to base them on would be a list of strangers. */
  if (!authUser?.id) return null;
  if (pathname === "/ai" || pathname.startsWith("/messages")) return null;

  const match = matchProfileFrom(userBusiness, profile, authUser.id);
  const productPicks = suggestProducts(products, match, 3);
  const rfqPicks = suggestRequirements(rfqs, match, 3);
  /* Was `products.some((p) => match.ownIds.has(p.dbId || p.id))`, comparing a
     product's own id to a business id — never true, so a business with a full
     catalogue was still told to "add a product". Same root cause as the filter
     above, now one shared predicate. */
  const gap = suggestionGap(match, hasOwnProducts(products, match), {
    products: productPicks.length,
    requirements: rfqPicks.length,
  });

  return (
    <div
      ref={wrapRef}
      /* Directly under the "Grow my business" bubble, sharing its right edge so
         the two read as one stack rather than two unrelated floating things. */
      className="fixed right-[4.75rem] bottom-[8.5rem] z-40 lg:right-[5.25rem] lg:bottom-[4.75rem]"
    >
      {open ? (
        <div
          role="dialog"
          aria-label="Suggestions for your business"
          className="absolute right-0 bottom-12 w-[min(21rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line bg-card shadow-lift"
        >
          <header className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
            <Compass className="size-4 text-ai" />
            <p className="min-w-0 flex-1 text-[13px] font-extrabold text-ink">For you</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="flex size-7 items-center justify-center rounded-lg text-ink-3 transition hover:bg-card-2 hover:text-ink"
            >
              <X className="size-3.5" />
            </button>
          </header>

          <div className="max-h-[24rem] overflow-y-auto p-3.5">
            {reading ? (
              <p className="py-6 text-center text-[12.5px] text-ink-3">
                Reading your account…
              </p>
            ) : gap ? (
              /* One line and one button, not a wall of text. */
              <div className="py-2 text-center">
                <p className="text-[12.5px] leading-relaxed text-ink-2">{gap.line}</p>
                <Link
                  href={gap.href}
                  onClick={() => setOpen(false)}
                  className="mt-3 inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-ai px-3.5 text-[12.5px] font-bold text-white transition hover:brightness-110"
                >
                  {gap.cta} <ArrowRight className="size-3.5" />
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {productPicks.length ? (
                  <section>
                    <p className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wide text-ink-3 uppercase">
                      <Package className="size-3" /> Products you might need
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {productPicks.map(({ item, why }) => (
                        <Link
                          key={item.id}
                          href={`/product/${encodeURIComponent(item.slug || item.dbId || item.id)}`}
                          onClick={() => setOpen(false)}
                          className="block rounded-xl border border-line bg-bg p-2.5 transition hover:border-ai/30 hover:bg-card-2"
                        >
                          <p className="truncate text-[12.5px] font-bold text-ink">{item.title}</p>
                          <p className="mt-0.5 truncate text-[11.5px] text-ink-3">
                            {item.price}
                            {item.city ? ` · ${item.city}` : ""}
                          </p>
                          <p className="mt-1 text-[10.5px] text-ink-3">{why}</p>
                        </Link>
                      ))}
                    </div>
                    <Link
                      href="/marketplace"
                      onClick={() => setOpen(false)}
                      className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-bold text-ai hover:underline"
                    >
                      See all in Marketplace <ArrowRight className="size-3" />
                    </Link>
                  </section>
                ) : null}

                {rfqPicks.length ? (
                  <section>
                    <p className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wide text-ink-3 uppercase">
                      <ClipboardList className="size-3" /> Requirements that match you
                    </p>
                    <div className="mt-2 space-y-1.5">
                      {rfqPicks.map(({ item, why }) => (
                        <Link
                          key={item.id}
                          href={`/rfq/${encodeURIComponent(item.id)}`}
                          onClick={() => setOpen(false)}
                          className="block rounded-xl border border-line bg-bg p-2.5 transition hover:border-market/30 hover:bg-card-2"
                        >
                          <p className="line-clamp-2 text-[12.5px] font-bold text-ink">
                            {item.title}
                          </p>
                          <p className="mt-0.5 truncate text-[11.5px] text-ink-3">
                            {formatIndianBudget(item.budget)}
                            {item.city ? ` · ${item.city}` : ""}
                          </p>
                          <p className="mt-1 text-[10.5px] text-ink-3">{why}</p>
                        </Link>
                      ))}
                    </div>
                    <Link
                      href="/marketplace?tab=rfqs"
                      onClick={() => setOpen(false)}
                      className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-bold text-market hover:underline"
                    >
                      See all Requirements <ArrowRight className="size-3" />
                    </Link>
                  </section>
                ) : null}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Outlined, not filled: it belongs to the same AI family as the bubble
          above it without competing with it for the eye. */}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Suggestions for your business"
        className={cn(
          "flex items-center gap-1.5 rounded-full border border-ai/35 bg-card px-3 py-2 text-[12.5px] font-bold text-ai shadow-soft",
          "transition hover:bg-ai/[0.06] active:scale-95",
          "focus-visible:ring-2 focus-visible:ring-ai/50 focus-visible:outline-none",
          open && "bg-ai/[0.08]",
        )}
      >
        <Compass className="size-4" strokeWidth={2} />
        <span className="hidden sm:inline">For you</span>
      </button>
    </div>
  );
}
