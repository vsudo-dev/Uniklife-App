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
  Mic,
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

/**
 * Minimal shape of the bits of Web Speech this uses.
 *
 * TypeScript's DOM library still does not declare SpeechRecognition, and
 * pulling in a dependency for one optional button is not a trade worth making.
 */
type SpeechResultEvent = {
  results: { length: number; [i: number]: { 0: { transcript: string }; isFinal: boolean } };
};
type SpeechRecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  /* Distinct from stop(): abort() throws away anything pending instead of
     finalising it. That difference is the whole fix below. */
  abort: () => void;
};
type WindowWithSpeech = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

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
  initialQuery,
}: {
  open: boolean;
  onClose: () => void;
  surface: AskAiSurface;
  /** How many results the applied intent produced — drives the next step. */
  matchCount: number | null;
  /**
   * A sentence handed over from the search box.
   *
   * Without it, "Refine with AI" opened an empty panel and the reader had to
   * retype what they had just typed — which reads as the button losing their
   * work rather than passing it on.
   */
  initialQuery?: string;
  /** Hand the parsed intent back so the page can filter itself. */
  onApply: (intent: MarketIntent | null) => void;
}) {
  const signedIn = useStore((s) => !!s.authUser?.id);
  const [text, setText] = useState("");
  const [applied, setApplied] = useState<MarketIntent | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  /**
   * Speak instead of type.
   *
   * This box is the one place in the product where the ask is a whole sentence,
   * and typing "500 metres of cotton fabric under 2 lakh in Hyderabad" on a
   * phone keyboard is real work for someone who does most of their business by
   * voice. It is also the input most tolerant of a rough transcript, because
   * the parser only takes words, a city and a number out of it — a misheard
   * article changes nothing.
   *
   * Web Speech, deliberately, with no fallback service: it costs nothing, sends
   * no audio anywhere we control, and where it is missing the button simply is
   * not rendered rather than appearing and failing. Indian English is well
   * supported on Android Chrome, which is the combination that matters here.
   */
  const [listening, setListening] = useState(false);
  const [micAvailable, setMicAvailable] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  /* Bumped on every cancel, so a callback from a previous session can tell it
     is speaking for a listener nobody is waiting on any more. */
  const generation = useRef(0);

  useEffect(() => {
    const Ctor =
      typeof window === "undefined"
        ? undefined
        : (window as WindowWithSpeech).SpeechRecognition ||
          (window as WindowWithSpeech).webkitSpeechRecognition;
    setMicAvailable(!!Ctor);
  }, []);

  /**
   * Cancel listening and throw away anything still in flight.
   *
   * THIS IS NOT `stop()`. stop() ends the capture and then FINALISES what it
   * heard, firing onresult with isFinal — so dismissing the panel mid-sentence
   * let a late transcript through, which called run() and filtered the page
   * after the panel was gone. From the user's side the marketplace rearranged
   * itself for no visible reason, seconds after they closed something. For an
   * audience already uneasy about software acting on its own, that is close to
   * the worst possible bug in this feature.
   *
   * abort() discards instead of finalising. The detached handlers and the
   * generation guard are belt and braces: browsers differ on whether a queued
   * event still arrives after abort, and this must not depend on that.
   */
  function cancelListening() {
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    generation.current += 1;
    setListening(false);
    if (!rec) return;
    rec.onresult = null;
    rec.onerror = null;
    rec.onend = null;
    try {
      rec.abort();
    } catch {
      /* Some engines throw if it was never started. Nothing to recover. */
    }
  }

  function toggleMic() {
    if (listening) {
      cancelListening();
      return;
    }
    const Ctor =
      (window as WindowWithSpeech).SpeechRecognition ||
      (window as WindowWithSpeech).webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    /* en-IN rather than en-US: the vocabulary here is place names and Indian
       number words, and the difference between the two models on "Vijayawada"
       and "lakh" is the difference between usable and not. */
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.continuous = false;

    /* Anything from an older session is ignored, whatever the engine does. */
    const mine = generation.current;
    const isStale = () => mine !== generation.current;

    rec.onresult = (event: SpeechResultEvent) => {
      if (isStale()) return;
      let transcript = "";
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0].transcript;
      }
      setText(transcript);
      /* Only search once they have stopped speaking — running on every interim
         result would filter the page against half a sentence. */
      if (event.results[event.results.length - 1].isFinal) {
        setListening(false);
        run(transcript);
      }
    };
    rec.onerror = () => {
      if (!isStale()) setListening(false);
    };
    rec.onend = () => {
      if (!isStale()) setListening(false);
    };

    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  /* Dismissing the panel cancels rather than submits — closing something is
     never a request to act on it. Also covers unmount. */
  useEffect(() => {
    if (!open) cancelListening();
    return () => cancelListening();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  /**
   * Run a handed-over question once per opening.
   *
   * Keyed on `open` rather than on the query so re-renders cannot re-run it,
   * and cleared on close so the next opening starts fresh rather than
   * resurrecting an old search.
   */
  const seeded = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      seeded.current = null;
      return;
    }
    const q = initialQuery?.trim();
    if (!q || seeded.current === q) return;
    seeded.current = q;
    setText(q);
    const parsed = parseMarketIntent(q);
    setApplied(parsed);
    onApply(parsed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialQuery]);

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
          point is to filter what you are already looking at.

          ── ON THESE Z-INDEXES ──────────────────────────────────────────────
          This started at z-40/z-50 and the floating dock is z-[55], so the
          dock sat ON TOP of the panel's footer: it covered "Ask Unik AI a full
          question" and swallowed the click. The link was reported as dead and
          it was never dead — it was underneath a button.

          The order that has to hold: dock (55) < this panel < toasts (90) <
          modals (95/100). Below the toasts so a confirmation is still readable,
          and below the modals so the requirement sheet this panel opens appears
          OVER it rather than behind it. */}
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="fixed inset-0 z-[60] bg-ink/25 backdrop-blur-[1px]"
      />

      <aside
        role="dialog"
        aria-label="Ask AI"
        className={cn(
          "fixed z-[65] flex flex-col overflow-hidden bg-card shadow-lift",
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
              className={cn("input !pl-9", micAvailable && "!pr-10")}
              aria-label="Describe what you need"
            />
            {micAvailable ? (
              <button
                type="button"
                onClick={toggleMic}
                aria-label={listening ? "Stop listening" : "Speak instead of typing"}
                aria-pressed={listening}
                className={cn(
                  "absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg transition",
                  listening
                    ? "bg-danger/12 text-danger"
                    : "text-ink-3 hover:bg-card-2 hover:text-ink",
                )}
              >
                <Mic className={cn("size-4", listening && "animate-pulse")} />
              </button>
            ) : null}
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
