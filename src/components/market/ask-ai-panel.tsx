"use client";

/**
 * "Ask AI" for the marketplace and the directory.
 *
 * ── ONE ASSISTANT, NOT A FOURTH ───────────────────────────────────────────
 * This platform already has three ways to reach the AI: the Unik AI nav item,
 * the floating "Grow my business" bubble, and the named agents pinned in
 * Messages. A fourth independent one would recreate exactly the duplication
 * the Suppliers-vs-Directory overlap taught us to avoid. So this panel does
 * one narrow job — turning a sourcing sentence into filters — and hands
 * anything conversational to the real assistant at /ai, carrying the question
 * with it.
 *
 * ── IT DOES NOT ACT ON YOUR BEHALF ────────────────────────────────────────
 * The most valuable thing here is "nothing matched — post this as a
 * requirement instead", with the form already filled in. It fills the form and
 * stops. A requirement is public and carries the owner's business name; an
 * assistant that publishes one unasked is the "software deciding for me" that
 * this audience is rightly wary of, and one bad surprise costs more trust than
 * the convenience ever earns back.
 *
 * ── IT SHOWS ITS WORKING ──────────────────────────────────────────────────
 * Every interpretation is listed back in plain words — "words: cotton fabric ·
 * city: Hyderabad · budget: up to ₹2,00,000". Because the parsing is
 * deterministic (see lib/market-intent.ts) that list is the truth rather than
 * a claim about it, and a reader who disagrees can see precisely which part to
 * correct.
 *
 * ── AND IT ALWAYS OFFERS THE MANUAL PATH ──────────────────────────────────
 * Some people will trust a form more than an assistant, and they are not
 * wrong. Every state here keeps a plain way to do it yourself visible.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { openCreateSheet, useStore } from "@/lib/store";
import {
  formatRupees,
  parseMarketIntent,
  type MarketIntent,
} from "@/lib/market-intent";
import { cn } from "@/lib/utils";

export type AskAiSurface = "marketplace" | "directory";

const EXAMPLES: Record<AskAiSurface, string[]> = {
  marketplace: [
    "500 metres of cotton fabric under ₹2 lakh in Hyderabad",
    "200 kg steel rods in Guntur",
    "packaging boxes under ₹50,000",
  ],
  directory: [
    "textile manufacturers in Vijayawada",
    "GST verified packaging suppliers near me",
    "exporters in Visakhapatnam",
  ],
};

export function AskAiPanel({
  open,
  onClose,
  surface,
  matchCount,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  surface: AskAiSurface;
  /** How many results the applied intent produced — drives the next step. */
  matchCount: number | null;
  /** Hand the parsed intent back so the page can filter itself. */
  onApply: (intent: MarketIntent | null) => void;
}) {
  const signedIn = useStore((s) => !!s.authUser?.id);
  const [text, setText] = useState("");
  const [applied, setApplied] = useState<MarketIntent | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  /* Escape closes, like every other dismissible surface in the app. */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  function run(value: string) {
    const query = value.trim();
    if (!query) return;
    setText(query);
    const intent = parseMarketIntent(query);
    setApplied(intent);
    onApply(intent);
  }

  function reset() {
    setText("");
    setApplied(null);
    onApply(null);
  }

  if (!open) return null;

  const nothingFound = applied && matchCount === 0;
  const few = applied && matchCount !== null && matchCount > 0 && matchCount <= 2;

  return (
    <>
      {/* Dim, not a full modal — the list behind stays visible, because the
          point is to filter what you are already looking at. */}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="fixed inset-0 z-40 bg-ink/25 backdrop-blur-[1px]"
      />

      <aside
        role="dialog"
        aria-label="Ask AI"
        className={cn(
          "fixed z-50 flex flex-col overflow-hidden bg-card shadow-lift",
          /* Bottom sheet on phones, side drawer from sm up. */
          "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-2xl",
          "sm:inset-y-0 sm:right-0 sm:left-auto sm:w-[26rem] sm:max-h-none sm:rounded-none sm:border-l sm:border-line",
        )}
      >
        <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <span className="flex size-8 items-center justify-center rounded-xl bg-ai/12 text-ai">
            <Sparkles className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-extrabold tracking-tight text-ink">Ask AI</p>
            <p className="text-[11.5px] text-ink-3">
              Describe what you need in your own words.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-8 items-center justify-center rounded-lg text-ink-3 transition hover:bg-card-2 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(text);
            }}
            className="relative"
          >
            <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3" />
            <input
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="500 metres of cotton under ₹2 lakh in Hyderabad"
              className="input !pl-9"
              aria-label="Describe what you need"
            />
          </form>

          {!applied ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
                Try
              </p>
              {EXAMPLES[surface].map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => run(ex)}
                  className="block w-full rounded-xl border border-line bg-bg px-3 py-2 text-left text-[12.5px] text-ink-2 transition hover:border-brand/30 hover:bg-card-2 hover:text-ink"
                >
                  {ex}
                </button>
              ))}
            </div>
          ) : (
            <>
              {/* THE WORKING, SHOWN. Not a claim about what it understood —
                  the actual list of parts it matched. */}
              <div className="rounded-xl border border-line bg-card-2/50 p-3">
                <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
                  What I searched for
                </p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {applied.used.length ? (
                    applied.used.map((u) => (
                      <li
                        key={u}
                        className="rounded-md bg-bg px-2 py-0.5 text-[11.5px] font-semibold text-ink-2"
                      >
                        {u}
                      </li>
                    ))
                  ) : (
                    <li className="text-[12px] text-ink-3">
                      Nothing specific — showing everything.
                    </li>
                  )}
                </ul>
                {matchCount !== null ? (
                  <p className="mt-2 text-[12.5px] font-semibold text-ink">
                    {matchCount} {matchCount === 1 ? "match" : "matches"} on the page behind
                    this panel.
                  </p>
                ) : null}
              </div>

              {/* The high-value move: no match becomes a requirement. */}
              {nothingFound || few ? (
                <div className="rounded-xl border border-market/30 bg-market/5 p-3">
                  <p className="text-[12.5px] font-bold text-ink">
                    {nothingFound
                      ? "Nothing listed matches that."
                      : "Not many matches for that."}
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-ink-2">
                    Post it as a requirement and verified sellers come to you with
                    quotes.
                    {applied.maxBudget
                      ? ` Budget up to ${formatRupees(applied.maxBudget)}.`
                      : ""}
                  </p>
                  {/* Signed out, opening the sheet lands on "you need a
                      business workspace", which from here reads as the button
                      being broken. Say what the next step actually is. */}
                  {signedIn ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          /* Fills the form. Does not post it. */
                          openCreateSheet("requirement", {
                            prefill: {
                              title: text.trim(),
                              quantity: applied.quantity,
                              budget: applied.maxBudget
                                ? formatRupees(applied.maxBudget)
                                : undefined,
                              city: applied.city,
                            },
                          });
                          onClose();
                        }}
                        className={btn("market", "sm", "mt-2.5 w-full")}
                      >
                        <ClipboardList className="size-3.5" />
                        Fill in a requirement for me
                      </button>
                      <p className="mt-1.5 text-center text-[11px] text-ink-3">
                        You review it before anything is posted.
                      </p>
                    </>
                  ) : (
                    <Link
                      href="/login?next=%2Fmarketplace%3Ftab%3Drfqs"
                      onClick={onClose}
                      className={btn("market", "sm", "mt-2.5 w-full")}
                    >
                      <ClipboardList className="size-3.5" />
                      Sign in to post this
                    </Link>
                  )}
                </div>
              ) : null}

              <button
                type="button"
                onClick={reset}
                className="w-full rounded-xl border border-line px-3 py-2 text-[12.5px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink"
              >
                Clear and start again
              </button>
            </>
          )}
        </div>

        {/* ALWAYS A HUMAN-SHAPED WAY OUT. */}
        <footer className="space-y-1.5 border-t border-line px-4 py-3">
          <Link
            href={text.trim() ? `/ai?q=${encodeURIComponent(text.trim())}` : "/ai"}
            onClick={onClose}
            className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ai hover:underline"
          >
            <Sparkles className="size-3.5" />
            Ask Unik AI a full question
            <ArrowRight className="size-3" />
          </Link>
          {signedIn ? (
            <button
              type="button"
              onClick={() => {
                openCreateSheet("requirement");
                onClose();
              }}
              className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-2 hover:text-ink hover:underline"
            >
              Or post a requirement yourself
            </button>
          ) : (
            <Link
              href="/login?next=%2Fmarketplace%3Ftab%3Drfqs"
              onClick={onClose}
              className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink-2 hover:text-ink hover:underline"
            >
              Or post a requirement yourself
            </Link>
          )}
        </footer>
      </aside>
    </>
  );
}

/**
 * The launcher pill.
 *
 * Outline rather than filled, and deliberately NOT a new signature colour.
 * The marketplace accent is orange and it already means "do the main thing on
 * this page" — Get quote, Post a requirement. Introducing a second filled
 * colour for AI would put two primary-looking actions side by side and make
 * the page argue with itself. Assistance should look like assistance.
 */
export function AskAiButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-ai/30 bg-ai/[0.06] px-3 text-[12px] font-bold text-ai transition hover:bg-ai/12"
    >
      <Sparkles className="size-3.5" />
      Ask AI
    </button>
  );
}
