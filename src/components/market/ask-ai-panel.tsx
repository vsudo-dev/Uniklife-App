"use client";

/**
 * "Ask AI" — a centred dialog that shows its working and then shows the answer.
 *
 * ── WHY A DIALOG AND NOT A DRAWER ─────────────────────────────────────────
 * This was a drawer pinned to the right edge. On a laptop that reads as a
 * settings panel — something docked and secondary — when the thing it does is
 * the opposite: you asked a question and it is answering. A centred dialog
 * says "this is the task now", which is what pressing it actually meant.
 *
 * On a phone it stays a bottom sheet, because a centred box on a 390px screen
 * is a drawer with worse ergonomics.
 *
 * ── IT HAS TO SHOW THE MATCHES, NOT COUNT THEM ────────────────────────────
 * The first version ended on "2 matches on the page behind this" and stopped.
 * That is a receipt, not an answer: it names a number and then asks the reader
 * to close the dialog, find the two rows themselves, and trust that they were
 * the ones meant. So the matches are listed here, each a link straight to the
 * thing, with the figure that decides it — price or budget — on the row.
 *
 * The rows are handed in by the page rather than recomputed, and both sides
 * judge a listing with the same `matchesIntent`. A dialog whose list disagreed
 * with its own count would undermine the one thing it is asking for.
 *
 * ── AND IT KNOWS WHO IS ASKING ────────────────────────────────────────────
 * A second mode answers the question this audience actually opens the
 * marketplace with — "is there anything here for me?" — from their own trade
 * and city rather than from a sentence they have to compose. It reuses
 * `lib/suggestions`, so "relevant to this business" has one definition; every
 * row carries the reason it was picked, in the reader's terms.
 *
 * ── ON SHOWING THE WORK ───────────────────────────────────────────────────
 * The parse is instant — it is a regex, not a round trip. Revealing it in
 * stages is therefore a choice, and the honest justification is legibility
 * rather than theatre: the reader needs to see WHICH filters were applied, and
 * four constraints appearing at once is a wall they will skip. Arriving one at
 * a time, each named as it lands, is the difference between "it did something"
 * and "it looked for cotton, in Hyderabad, under two lakh".
 *
 * Kept to about a second in total. Any longer and it stops being an
 * explanation and starts being a wait.
 *
 * ── ONE ASSISTANT, NOT A FOURTH ───────────────────────────────────────────
 * There are already three ways to reach the AI here: the nav item, the floating
 * bubble, and the agents pinned in Messages. So this does two narrow jobs —
 * turning a sourcing sentence into filters, and matching a business to what is
 * open — and hands anything conversational to /ai with the question attached.
 *
 * It fills the requirement form and stops. A requirement is public and carries
 * the owner's business name; an assistant that publishes one unasked is exactly
 * the software-deciding-for-me this audience is wary of.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Briefcase,
  ClipboardList,
  Loader2,
  Mic,
  Package,
  Search,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { openCreateSheet, useStore } from "@/lib/store";
import { useVoiceInput } from "@/lib/use-voice-input";
import {
  formatRupees,
  parseMarketIntent,
  type MarketIntent,
} from "@/lib/market-intent";
import { formatIndianBudget } from "@/lib/marketplace-rfq";
import {
  matchProfileFrom,
  suggestProducts,
  suggestRequirements,
  suggestionGap,
  hasOwnProducts,
} from "@/lib/suggestions";
import { slugify } from "@/lib/entities";
import { cn } from "@/lib/utils";

export type AskAiSurface = "marketplace" | "directory";

/**
 * One result the dialog can show and link to.
 *
 * Deliberately flat rather than a `Product | Business | Rfq` union: the page
 * already knows how to describe its own rows, and a union here would drag three
 * shapes of formatting into a component whose job is to list them.
 */
export type AiMatch = {
  key: string;
  href: string;
  kind: "product" | "supplier" | "rfq";
  title: string;
  /** The number that decides it — price, or budget. Suppliers have none. */
  figure?: string;
  meta: string;
  verified?: boolean;
  /** Only in "for my business" mode: why this one was chosen. */
  why?: string;
};

const KIND_ICON = {
  product: Package,
  supplier: Store,
  rfq: ClipboardList,
} as const;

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

/** What the reader watches happen, in order, in each mode. */
const STEPS = {
  ask: [
    { label: "Reading your words", ms: 320 },
    { label: "Applying filters", ms: 380 },
    { label: "Matching listings", ms: 340 },
  ],
  mine: [
    { label: "Reading your business", ms: 320 },
    { label: "Matching your trade and city", ms: 380 },
    { label: "Ranking what is open now", ms: 340 },
  ],
} as const;

type Mode = "ask" | "mine";

export function AskAiPanel({
  open,
  onClose,
  surface,
  matchCount,
  matches = [],
  matchNoun = "match",
  onShowAll,
  onApply,
  initialQuery,
}: {
  open: boolean;
  onClose: () => void;
  surface: AskAiSurface;
  /** How many results the applied intent produced — drives the next step. */
  matchCount: number | null;
  /** The first few of those results, so the dialog can hand them over. */
  matches?: AiMatch[];
  /** "requirement", "product", "supplier" — for the "show all" line. */
  matchNoun?: string;
  /** Close and take the reader to the filtered grid. */
  onShowAll?: () => void;
  /** Hand the parsed intent back so the page can filter itself. */
  onApply: (intent: MarketIntent | null) => void;
  /** A sentence handed over from the search box. */
  initialQuery?: string;
}) {
  const signedIn = useStore((s) => !!s.authUser?.id);
  const [mode, setMode] = useState<Mode>("ask");
  const [text, setText] = useState("");
  const [applied, setApplied] = useState<MarketIntent | null>(null);
  /** -1 idle · 0..2 working · 3 done. */
  const [step, setStep] = useState(-1);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const runRef = useRef<(value: string) => void>(() => {});

  const steps = STEPS[mode];

  function clearTimers() {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  }

  /** Walk the named steps, then run `settle`. Shared by both modes. */
  function march(settle: () => void) {
    clearTimers();
    setStep(0);
    let elapsed = 0;
    steps.forEach((s, i) => {
      elapsed += s.ms;
      timers.current.push(
        setTimeout(() => {
          setStep(i + 1);
          if (i === steps.length - 1) settle();
        }, elapsed),
      );
    });
  }

  function run(value: string) {
    const query = value.trim();
    if (!query) return;
    setText(query);

    const intent = parseMarketIntent(query);
    setApplied(intent);
    /* Applied at the END so the list behind does not rearrange itself
       mid-explanation and pull the eye off the thing being explained. */
    march(() => onApply(intent));
  }
  runRef.current = run;

  /* Shared with the search field — one voice lifecycle, correct once. See the
     note in lib/use-voice-input on why this is not copied. */
  const voice = useVoiceInput({
    onInterim: setText,
    onFinal: (t) => runRef.current(t),
  });

  /* ── What this business is placed for ────────────────────────────────── */
  const userBusiness = useStore((s) => s.userBusiness);
  const userProfile = useStore((s) => s.userProfile);
  const authUserId = useStore((s) => s.authUser?.id);
  const allProducts = useStore((s) => s.products);
  const allRfqs = useStore((s) => s.rfqs);

  const match = useMemo(
    () => matchProfileFrom(userBusiness, userProfile, authUserId),
    [userBusiness, userProfile, authUserId],
  );

  const mine = useMemo(() => {
    const requirements: AiMatch[] = suggestRequirements(allRfqs, match, 4).map(
      ({ item, why }) => ({
        key: `r-${item.id}`,
        href: `/rfq/${encodeURIComponent(item.id)}`,
        kind: "rfq" as const,
        title: item.title,
        figure: formatIndianBudget(item.budget),
        meta: [item.category, item.city].filter(Boolean).join(" · "),
        why,
      }),
    );
    const products: AiMatch[] = suggestProducts(allProducts, match, 3).map(
      ({ item, why }) => ({
        key: `p-${item.dbId || item.id}`,
        href: `/product/${encodeURIComponent(item.slug || item.dbId || item.id)}`,
        kind: "product" as const,
        title: item.title,
        figure: item.price,
        meta: [item.seller, item.city].filter(Boolean).join(" · "),
        verified: item.sellerVerified,
        why,
      }),
    );
    return {
      requirements,
      products,
      gap: suggestionGap(match, hasOwnProducts(allProducts, match), {
        products: products.length,
        requirements: requirements.length,
      }),
    };
  }, [allRfqs, allProducts, match]);

  /**
   * The same profile, expressed as a filter the page can run.
   *
   * This is what "no filter search for my own business" was asking for: the
   * rows above answer "what is here for me", and this narrows the whole grid to
   * the same trade and city so the reader can keep browsing inside it.
   */
  const mineIntent: MarketIntent | null =
    match.usable && (match.category || match.city)
      ? {
          keywords: match.category.toLowerCase(),
          city: match.city || undefined,
          used: [
            match.category ? `trade: ${match.category}` : null,
            match.city ? `city: ${match.city}` : null,
          ].filter((u): u is string => !!u),
        }
      : null;

  function runMine() {
    setApplied(null);
    march(() => {});
  }

  function reset() {
    clearTimers();
    setText("");
    setApplied(null);
    setStep(-1);
    onApply(null);
  }

  function switchMode(next: Mode) {
    if (next === mode) return;
    clearTimers();
    setMode(next);
    setApplied(null);
    setStep(-1);
  }

  /* Entering "for my business" runs itself — there is nothing to type, so
     making the reader press a second button to see what is already known about
     them would be a step that exists only to have a step. */
  useEffect(() => {
    if (!open || mode !== "mine") return;
    setStep(0);
    let elapsed = 0;
    const local: ReturnType<typeof setTimeout>[] = [];
    STEPS.mine.forEach((s, i) => {
      elapsed += s.ms;
      local.push(setTimeout(() => setStep(i + 1), elapsed));
    });
    timers.current.push(...local);
    return () => local.forEach(clearTimeout);
  }, [open, mode]);

  useEffect(() => {
    if (open && mode === "ask") inputRef.current?.focus();
  }, [open, mode]);

  /* A question handed over from the search box, run once per opening. Keyed on
     `open` so a re-render cannot re-ask, and cleared on close so the next
     opening starts fresh rather than resurrecting an old search. */
  const seeded = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      seeded.current = null;
      clearTimers();
      setMode("ask");
      return;
    }
    const q = initialQuery?.trim();
    if (!q || seeded.current === q) return;
    seeded.current = q;
    runRef.current(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialQuery]);

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const working = step >= 0 && step < steps.length;
  const done = step >= steps.length;
  const progress = step < 0 ? 0 : Math.round((step / steps.length) * 100);
  const nothingFound = mode === "ask" && done && matchCount === 0;
  const few =
    mode === "ask" && done && matchCount !== null && matchCount > 0 && matchCount <= 2;
  const more = matchCount !== null ? matchCount - matches.length : 0;

  /* Constraints appear as they are applied, so "Applying filters" is something
     the reader watches rather than a label taken on trust. */
  const summary = mode === "mine" ? mineIntent?.used ?? [] : applied?.used ?? [];
  const chips = done ? summary : summary.slice(0, Math.max(0, step) * 2);

  return (
    <>
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        /* Above the floating dock (55), below toasts (90) and modals (95) so
           the requirement sheet this opens still lands on top of it. */
        className="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-[2px]"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Ask AI"
        className={cn(
          "fixed z-[65] flex flex-col overflow-hidden bg-card shadow-lift",
          /* Bottom sheet on a phone. */
          "inset-x-0 bottom-0 max-h-[88dvh] rounded-t-2xl",
          /* Centred dialog from sm up — the task, not a side panel. */
          "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[80vh] sm:w-[min(34rem,calc(100vw-3rem))]",
          "sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:border-line",
        )}
      >
        <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <span className="flex size-8 items-center justify-center rounded-xl bg-ai/12 text-ai">
            <Sparkles className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-extrabold tracking-tight text-ink">Ask AI</p>
            <p className="text-[11.5px] text-ink-3">
              {mode === "ask"
                ? "Describe what you need in your own words."
                : "Matched to your trade and city."}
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

        {/* Two questions, not two products: "find me this" and "what is here
            for me". The second is the one an owner opens the marketplace with,
            and it had no way in. */}
        <div
          role="tablist"
          aria-label="What to ask"
          className="flex gap-1 border-b border-line bg-card-2/40 px-2 py-1.5"
        >
          {(
            [
              { id: "ask" as const, label: "Find something", icon: Search },
              { id: "mine" as const, label: "For my business", icon: Briefcase },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const on = mode === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => switchMode(t.id)}
                className={cn(
                  "inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-[12.5px] font-bold transition",
                  on
                    ? "bg-card text-ai shadow-soft"
                    : "text-ink-3 hover:bg-card hover:text-ink",
                )}
              >
                <Icon className="size-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {mode === "ask" ? (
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
                className={cn("input !pl-9", voice.available && "!pr-10")}
                aria-label="Describe what you need"
              />
              {voice.available ? (
                <button
                  type="button"
                  onClick={voice.toggle}
                  aria-pressed={voice.listening}
                  aria-label={voice.listening ? "Stop listening" : "Speak instead of typing"}
                  className={cn(
                    "absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg transition",
                    voice.listening
                      ? "bg-danger/12 text-danger"
                      : "text-ink-3 hover:bg-card-2 hover:text-ink",
                  )}
                >
                  <Mic className={cn("size-4", voice.listening && "animate-pulse")} />
                </button>
              ) : null}
            </form>
          ) : null}

          {mode === "ask" && step < 0 ? (
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">Try</p>
              {EXAMPLES[surface].map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => run(ex)}
                  className="block w-full rounded-xl border border-line bg-bg px-3 py-2 text-left text-[12.5px] text-ink-2 transition hover:border-line-strong hover:bg-card-2 hover:text-ink"
                >
                  {ex}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-line bg-card-2/50 p-3">
                {/* Determinate, because the work is: three named steps rather
                    than an unknowable wait. A spinner alone would say less
                    than the step names already do. */}
                <div className="flex items-center gap-2">
                  {working ? (
                    <Loader2 className="size-3.5 shrink-0 animate-spin text-ai" />
                  ) : (
                    <Sparkles className="size-3.5 shrink-0 text-ai" />
                  )}
                  <p className="min-w-0 flex-1 text-[12.5px] font-bold text-ink">
                    {working
                      ? steps[step].label
                      : mode === "mine"
                        ? match.descriptor
                          ? `Because you are ${match.descriptor}`
                          : "What I matched on"
                        : "What I searched for"}
                  </p>
                  <span className="shrink-0 text-[11px] font-bold tabular-nums text-ink-3">
                    {done ? "100%" : `${progress}%`}
                  </span>
                </div>

                <div className="mt-2 h-1 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-ai transition-[width] duration-300 ease-out"
                    style={{ width: `${done ? 100 : Math.max(8, progress)}%` }}
                  />
                </div>

                <ul className="mt-2.5 flex flex-wrap gap-1.5">
                  {chips.length ? (
                    chips.map((u) => (
                      <li
                        key={u}
                        className="rounded-md bg-bg px-2 py-0.5 text-[11.5px] font-semibold text-ink-2"
                      >
                        {u}
                      </li>
                    ))
                  ) : (
                    <li className="text-[12px] text-ink-3">
                      {mode === "mine" ? "Reading your profile…" : "Reading…"}
                    </li>
                  )}
                </ul>
              </div>

              {/* ── The answer ─────────────────────────────────────────── */}
              {done && mode === "ask" ? (
                matches.length ? (
                  <section className="space-y-1.5">
                    <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
                      {matchCount} {matchNoun}
                      {matchCount === 1 ? "" : "s"} found
                    </p>
                    {matches.map((m) => (
                      <MatchRow key={m.key} match={m} onClose={onClose} />
                    ))}
                    {more > 0 && onShowAll ? (
                      <button
                        type="button"
                        onClick={() => {
                          onShowAll();
                          onClose();
                        }}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-line px-3 py-2 text-[12.5px] font-bold text-ink-2 transition hover:border-line-strong hover:bg-card-2 hover:text-ink"
                      >
                        Show all {matchCount} on the page
                        <ArrowRight className="size-3.5" />
                      </button>
                    ) : null}
                  </section>
                ) : null
              ) : null}

              {done && mode === "mine" ? (
                <>
                  {mine.requirements.length ? (
                    <section className="space-y-1.5">
                      <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
                        Requirements you can quote on
                      </p>
                      {mine.requirements.map((m) => (
                        <MatchRow key={m.key} match={m} onClose={onClose} />
                      ))}
                    </section>
                  ) : null}

                  {mine.products.length ? (
                    <section className="space-y-1.5">
                      <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">
                        Suppliers worth knowing
                      </p>
                      {mine.products.map((m) => (
                        <MatchRow key={m.key} match={m} onClose={onClose} />
                      ))}
                    </section>
                  ) : null}

                  {mineIntent && (mine.requirements.length || mine.products.length) ? (
                    <button
                      type="button"
                      onClick={() => {
                        onApply(mineIntent);
                        onShowAll?.();
                        onClose();
                      }}
                      className={btn("primary", "sm", "w-full")}
                    >
                      <Sparkles className="size-3.5" />
                      Filter the page to my trade
                    </button>
                  ) : null}

                  {/* Nothing to show is a next step, not a blank box. */}
                  {mine.gap && !mine.requirements.length && !mine.products.length ? (
                    <div className="rounded-xl border border-line bg-bg p-3">
                      <p className="text-[12.5px] leading-relaxed text-ink-2">
                        {mine.gap.line}
                      </p>
                      <Link
                        href={mine.gap.href}
                        onClick={onClose}
                        className={btn("outline", "sm", "mt-2.5 w-full")}
                      >
                        {mine.gap.cta}
                      </Link>
                    </div>
                  ) : null}
                </>
              ) : null}

              {nothingFound || few ? (
                <div className="rounded-xl border border-market/30 bg-market/5 p-3">
                  <p className="text-[12.5px] font-bold text-ink">
                    {nothingFound ? "Nothing listed matches that." : "Not many matches."}
                  </p>
                  <p className="mt-1 text-[12px] leading-relaxed text-ink-2">
                    Post it as a requirement and verified sellers come to you with quotes.
                    {applied?.maxBudget
                      ? ` Budget up to ${formatRupees(applied.maxBudget)}.`
                      : ""}
                  </p>
                  {signedIn ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          /* Fills the form. Does not post it. */
                          openCreateSheet("requirement", {
                            prefill: {
                              title: text.trim(),
                              quantity: applied?.quantity,
                              budget: applied?.maxBudget
                                ? formatRupees(applied.maxBudget)
                                : undefined,
                              city: applied?.city,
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
                    /* Carries the sentence through sign-in — coming back to an
                       empty marketplace would lose what the button promised. */
                    <Link
                      href={`/login?next=${encodeURIComponent(
                        `/marketplace?tab=rfqs&post=${encodeURIComponent(text.trim())}`,
                      )}`}
                      onClick={onClose}
                      className={btn("market", "sm", "mt-2.5 w-full")}
                    >
                      <ClipboardList className="size-3.5" />
                      Sign in to post this
                    </Link>
                  )}
                </div>
              ) : null}

              {done && mode === "ask" ? (
                <button
                  type="button"
                  onClick={reset}
                  className="w-full rounded-xl border border-line px-3 py-2 text-[12.5px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink"
                >
                  Clear and start again
                </button>
              ) : null}

              {done && mode === "mine" ? (
                <button
                  type="button"
                  onClick={runMine}
                  className="w-full rounded-xl border border-line px-3 py-2 text-[12.5px] font-semibold text-ink-2 transition hover:bg-card-2 hover:text-ink"
                >
                  Match again
                </button>
              ) : null}
            </>
          )}
        </div>

        {/* Always a human-shaped way out. */}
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
      </div>
    </>
  );
}

/**
 * One result, as a link.
 *
 * The figure sits on its own line at the right rather than inside the meta
 * string, because price and budget are what the reader is scanning for and a
 * number buried in a middle-dot list is a number nobody finds.
 */
function MatchRow({ match, onClose }: { match: AiMatch; onClose: () => void }) {
  const Icon = KIND_ICON[match.kind];
  return (
    <Link
      href={match.href}
      onClick={onClose}
      className="flex items-start gap-2.5 rounded-xl border border-line bg-bg px-3 py-2.5 transition hover:border-line-strong hover:bg-card-2"
    >
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-card text-ink-3">
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1">
          <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-ink">
            {match.title}
          </span>
          {match.verified ? (
            <BadgeCheck className="size-3.5 shrink-0 text-success" />
          ) : null}
          {match.figure ? (
            <span className="shrink-0 text-[12.5px] font-extrabold tabular-nums text-ink">
              {match.figure}
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block truncate text-[11.5px] text-ink-3">{match.meta}</span>
        {match.why ? (
          <span className="mt-0.5 block truncate text-[11px] font-medium text-ink-3">
            {match.why}
          </span>
        ) : null}
      </span>
      <ArrowRight className="mt-1.5 size-3.5 shrink-0 text-ink-3" />
    </Link>
  );
}

/**
 * The launcher pill.
 *
 * Outline rather than filled, and deliberately not a second signature colour.
 * Orange already means "do the main thing on this page"; a filled AI button
 * beside it would put two primary-looking actions side by side.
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

/** Kept for the directory, which builds supplier rows from its own list. */
export function supplierMatch(b: {
  id?: string;
  slug?: string;
  name: string;
  category?: string;
  city?: string;
  gst?: boolean;
  verified?: boolean;
}): AiMatch {
  return {
    key: `b-${b.id || b.slug || b.name}`,
    href: `/business/${b.slug || slugify(b.name)}`,
    kind: "supplier",
    title: b.name,
    meta: [b.category, b.city].filter(Boolean).join(" · "),
    verified: b.gst || b.verified,
  };
}
