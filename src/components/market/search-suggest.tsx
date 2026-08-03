"use client";

/**
 * The search box, as an answer rather than a filter.
 *
 * ── WHAT CHANGED AND WHY ──────────────────────────────────────────────────
 * Typing used to narrow the grid below and nothing else, which means the box
 * could only ever help somebody who already knew roughly what was down there.
 * A buyer who types "cotton under 2 lakh" wants to be shown the cotton and the
 * price — not to be handed a shorter list and left to scan it.
 *
 * So this reads the sentence as it is typed and answers with actual rows:
 * products with their price, suppliers with their trust, requirements with
 * their budget, each one a link straight to the thing. The grid still filters
 * underneath, so nothing is lost if the answer is not in the first few.
 *
 * ── IT UNDERSTANDS MONEY, PLACE AND QUANTITY ──────────────────────────────
 * Parsing is `lib/market-intent`, the same deterministic reader the Ask AI
 * panel uses — "2 lakh", "₹2,00,000", "2L" and "under 50k" all land on the
 * same number, and a city or quantity in the sentence is lifted out rather
 * than searched for as text. Sharing it matters: two parsers would drift, and
 * the one place a user would notice is precisely where they compare what the
 * box did with what the assistant did.
 *
 * ── AND IT SAYS WHAT IT UNDERSTOOD ────────────────────────────────────────
 * A line above the results names the parts it used — city, budget, quantity.
 * Because the parsing is deterministic that line is the truth rather than a
 * claim about it, and a reader who disagrees can see exactly which word to
 * change. Guessing silently is what makes search feel like a slot machine.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BadgeCheck,
  ClipboardList,
  CornerDownLeft,
  Package,
  Sparkles,
  Store,
} from "lucide-react";
import {
  budgetCeilingOf,
  formatRupees,
  parseMarketIntent,
} from "@/lib/market-intent";
import { formatIndianBudget } from "@/lib/marketplace-rfq";
import { slugify } from "@/lib/entities";
import { openCreateSheet, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { Business, Product, Rfq } from "@/lib/mock";

type Row = {
  key: string;
  href: string;
  kind: "product" | "supplier" | "rfq";
  title: string;
  /** The number that decides it — price, or budget. Suppliers have none. */
  figure?: string;
  meta: string;
  verified?: boolean;
};

const KIND_ICON = {
  product: Package,
  supplier: Store,
  rfq: ClipboardList,
} as const;

const KIND_LABEL = {
  product: "Product",
  supplier: "Supplier",
  rfq: "Requirement",
} as const;

export function SearchSuggest({
  query,
  open,
  products,
  businesses,
  rfqs,
  onClose,
  onAskAi,
}: {
  query: string;
  open: boolean;
  products: Product[];
  businesses: Business[];
  rfqs: Rfq[];
  onClose: () => void;
  onAskAi: () => void;
}) {
  const router = useRouter();
  const signedIn = useStore((s) => !!s.authUser?.id);
  const [active, setActive] = useState(0);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const intent = useMemo(() => parseMarketIntent(query), [query]);

  const rows = useMemo<Row[]>(() => {
    const words = intent.keywords.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length && !intent.city && !intent.maxBudget) return [];

    /* A row survives if every structured part the sentence stated is satisfied.
       Free text only has to match one word, because "cotton twill fabric" should
       still find "cotton twill". */
    const hits = (hay: string) =>
      !words.length || words.some((w) => hay.toLowerCase().includes(w));
    const cityOk = (city?: string | null) =>
      !intent.city || (city || "").toLowerCase() === intent.city.toLowerCase();
    const budgetOk = (budget?: string | null) => {
      if (!intent.maxBudget) return true;
      const low = budgetCeilingOf(budget ?? undefined);
      /* Unpriced is not evidence of being too expensive. */
      return low === null || low <= intent.maxBudget;
    };

    const out: Row[] = [];

    for (const p of products) {
      if (out.filter((r) => r.kind === "product").length >= 3) break;
      if (!hits(`${p.title} ${p.seller} ${p.city}`)) continue;
      if (!cityOk(p.city) || !budgetOk(p.price)) continue;
      out.push({
        key: `p-${p.dbId || p.id}`,
        href: `/product/${encodeURIComponent(p.slug || p.dbId || p.id)}`,
        kind: "product",
        title: p.title,
        figure: p.price,
        meta: [p.seller, p.city].filter(Boolean).join(" · "),
        verified: p.sellerVerified,
      });
    }

    for (const b of businesses) {
      if (out.filter((r) => r.kind === "supplier").length >= 3) break;
      if (!hits(`${b.name} ${b.category} ${b.city} ${b.blurb}`)) continue;
      if (!cityOk(b.city)) continue;
      out.push({
        key: `b-${b.id || b.slug || b.name}`,
        href: `/business/${b.slug || slugify(b.name)}`,
        kind: "supplier",
        title: b.name,
        meta: [b.category, b.city].filter(Boolean).join(" · "),
        verified: b.gst || b.verified,
      });
    }

    for (const r of rfqs) {
      if (out.filter((x) => x.kind === "rfq").length >= 3) break;
      if (r.status !== "open") continue;
      if (!hits(`${r.title} ${r.category} ${r.city}`)) continue;
      if (!cityOk(r.city) || !budgetOk(r.budget)) continue;
      out.push({
        key: `r-${r.id}`,
        href: `/rfq/${encodeURIComponent(r.id)}`,
        kind: "rfq",
        title: r.title,
        figure: formatIndianBudget(r.budget),
        meta: [r.category, r.city].filter(Boolean).join(" · "),
      });
    }

    return out;
  }, [intent, products, businesses, rfqs]);

  /* Reset the highlight whenever the answer changes, so Enter never fires on a
     row the reader has not seen. */
  useEffect(() => setActive(0), [query]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      if (!rows.length) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setActive((i) => (i + 1) % rows.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActive((i) => (i - 1 + rows.length) % rows.length);
      } else if (e.key === "Enter") {
        const row = rows[active];
        if (row) {
          e.preventDefault();
          onClose();
          router.push(row.href);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, rows, active, onClose, router]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open, onClose]);

  if (!open || query.trim().length < 2) return null;

  const understood = intent.used.filter((u) => !u.startsWith("words:"));

  return (
    <div
      ref={boxRef}
      role="listbox"
      aria-label="Suggestions"
      className="absolute inset-x-0 top-[3.25rem] z-30 overflow-hidden rounded-xl border border-line bg-card shadow-lift"
    >
      {understood.length ? (
        <p className="flex flex-wrap items-center gap-1.5 border-b border-line bg-card-2/50 px-3 py-2">
          <span className="text-[10.5px] font-extrabold tracking-wide text-ink-3 uppercase">
            Reading
          </span>
          {understood.map((u) => (
            <span
              key={u}
              className="rounded-md bg-bg px-1.5 py-0.5 text-[11px] font-semibold text-ink-2"
            >
              {u}
            </span>
          ))}
        </p>
      ) : null}

      {rows.length ? (
        <ul className="max-h-[19rem] overflow-y-auto py-1">
          {rows.map((row, i) => {
            const Icon = KIND_ICON[row.kind];
            return (
              <li key={row.key}>
                <button
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => {
                    onClose();
                    router.push(row.href);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2.5 px-3 py-2 text-left transition",
                    i === active ? "bg-card-2" : "hover:bg-card-2/60",
                  )}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-bg text-ink-3">
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-[13px] font-bold text-ink">{row.title}</span>
                      {row.verified ? (
                        <BadgeCheck className="size-3.5 shrink-0 text-success" />
                      ) : null}
                    </span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-ink-3">
                      {KIND_LABEL[row.kind]}
                      {row.meta ? ` · ${row.meta}` : ""}
                    </span>
                  </span>
                  {row.figure ? (
                    <span className="shrink-0 text-[13px] font-extrabold tabular-nums text-ink">
                      {row.figure}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="px-3 py-4 text-center text-[12.5px] text-ink-3">
          Nothing listed matches that
          {intent.maxBudget ? ` under ${formatRupees(intent.maxBudget)}` : ""}
          {intent.city ? ` in ${intent.city}` : ""}.
        </p>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
        <span className="hidden items-center gap-1 text-[11px] text-ink-3 sm:flex">
          <CornerDownLeft className="size-3" /> to open
        </span>
        {/* Two different promises, so two different actions.

            Both used to call the same handler, which opened an empty assistant
            panel — so "Turn this into a requirement" discarded the sentence the
            reader had just written and showed them a blank box. A button that
            loses your work is worse than no button.

            With matches, "Refine with AI" hands the sentence to the assistant.
            With none, the label promises a requirement, so it fills the
            requirement form — with what was typed, the budget, the quantity and
            the city already in place. It still does not post: the human presses
            the button. */}
        {rows.length ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              onAskAi();
            }}
            className="ml-auto inline-flex items-center gap-1.5 text-[12px] font-bold text-ai hover:underline"
          >
            <Sparkles className="size-3.5" />
            Refine with AI
            <ArrowRight className="size-3" />
          </button>
        ) : signedIn ? (
          <button
            type="button"
            onClick={() => {
              onClose();
              openCreateSheet("requirement", {
                prefill: {
                  title: query.trim(),
                  quantity: intent.quantity,
                  budget: intent.maxBudget ? formatRupees(intent.maxBudget) : undefined,
                  city: intent.city,
                },
              });
            }}
            className="ml-auto inline-flex items-center gap-1.5 text-[12px] font-bold text-market hover:underline"
          >
            <ClipboardList className="size-3.5" />
            Post this as a requirement
            <ArrowRight className="size-3" />
          </button>
        ) : (
          /**
           * Signed out, the sheet would land on "you need a business
           * workspace", which from here reads as the button being broken — so
           * this goes to sign-in instead.
           *
           * AND IT TAKES THE SENTENCE WITH IT. Sending them to /login and back
           * to an empty marketplace loses exactly what the button promised to
           * use, which is the same failure as the one this footer was just
           * fixed for — only spread across a round trip, where it is harder to
           * notice and more annoying to hit. The query rides in `post`, and the
           * marketplace opens a pre-filled requirement when it sees it.
           */
          <Link
            href={`/login?next=${encodeURIComponent(
              `/marketplace?tab=rfqs&post=${encodeURIComponent(query.trim())}`,
            )}`}
            onClick={onClose}
            className="ml-auto inline-flex items-center gap-1.5 text-[12px] font-bold text-market hover:underline"
          >
            <ClipboardList className="size-3.5" />
            Sign in to post this
            <ArrowRight className="size-3" />
          </Link>
        )}
      </div>
    </div>
  );
}
