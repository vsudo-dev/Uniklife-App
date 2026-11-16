"use client";

import { useEffect, useRef, useState } from "react";
import { Globe, Loader2, Sparkles } from "@/components/ui/icons";
import { nativeLangNative, STRINGS, type LocaleId, type NativeLangId } from "@/lib/i18n";
import {
  detectLang,
  needsTranslation,
  SOURCE_LANG_LABEL,
  translatePost,
  type DetectedLang,
} from "@/lib/translate";
import { useStore } from "@/lib/store";
import { LinkifiedText } from "@/components/ui/linkified-text";
import { MarkdownView } from "@/components/ai/markdown-view";
import { hasMarkdown, markdownToPlain } from "@/lib/markdown";
import { cn } from "@/lib/utils";

/**
 * Instagram / X style post body + Translate control.
 * - Always shows the original first (never auto-translates).
 * - On Translate → converts into the user's primary (native) language from Settings.
 * - See original restores the author's text.
 */
export function PostTranslate({
  text,
  className,
  collapsible = false,
}: {
  text: string;
  className?: string;
  /**
   * Feed behaviour: show two lines and an inline "…more". Off everywhere else —
   * a post opened on its own page or in the media viewer is already the thing
   * the reader asked for, so hiding its body there would be busywork.
   */
  collapsible?: boolean;
}) {
  const locale = useStore((s) => s.locale) as LocaleId;
  const nativeLang = useStore((s) => s.nativeLang) as NativeLangId;

  const source = detectLang(text);
  const canTranslate = needsTranslation(text, nativeLang);

  const [showTranslated, setShowTranslated] = useState(false);
  const [translated, setTranslated] = useState<string | null>(null);
  const [translatedFor, setTranslatedFor] = useState<NativeLangId | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const bodyRef = useRef<HTMLParagraphElement>(null);

  // Reset when post text or native language preference changes
  useEffect(() => {
    setTranslated(null);
    setTranslatedFor(null);
    setShowTranslated(false);
    setError(null);
    setLoading(false);
    abortRef.current?.abort();
  }, [text, nativeLang]);

  async function runTranslate() {
    if (!canTranslate || loading) return;
    if (translated && translatedFor === nativeLang) {
      setShowTranslated(true);
      return;
    }
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setLoading(true);
    setError(null);
    try {
      const res = await translatePost(text, nativeLang, {
        source: source === "unknown" ? undefined : source,
        signal: ac.signal,
      });
      if (ac.signal.aborted) return;
      setTranslated(res.text);
      setTranslatedFor(nativeLang);
      setShowTranslated(true);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setError("Couldn’t translate — try again");
    } finally {
      if (!ac.signal.aborted) setLoading(false);
    }
  }

  useEffect(() => () => abortRef.current?.abort(), []);

  const t = STRINGS[locale] ?? STRINGS.en;
  const display = showTranslated && translated ? translated : text;

  // Whether two lines actually hide anything can only be answered after layout:
  // it depends on the column width and the text itself. Re-measured on resize
  // so "more" appears and disappears as the card narrows.
  useEffect(() => {
    if (!collapsible || expanded) return;
    const el = bodyRef.current;
    if (!el) return;
    const measure = () => setOverflows(el.scrollHeight - el.clientHeight > 1);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [collapsible, expanded, display]);

  const clamped = collapsible && !expanded;
  /* Whether this body carries formatting at all, and the flattened version the
     clamped preview shows. Computed once per text rather than per render. */
  const formatted = hasMarkdown(display);
  const preview = formatted ? markdownToPlain(display) : display;
  const fromLabel =
    source === "unknown" ? "another language" : SOURCE_LANG_LABEL[source as DetectedLang];
  const toNative = nativeLangNative(nativeLang);
  const toEn = SOURCE_LANG_LABEL[nativeLang as DetectedLang] ?? nativeLang;

  // UI chrome labels: use app language when we have strings, else English
  const translateLabel = t.translate;
  const seeOriginalLabel = t.seeOriginal;
  const translatedByLabel =
    nativeLang === "te"
      ? STRINGS.te.translatedBy
      : nativeLang === "hi"
        ? STRINGS.hi.translatedBy
        : STRINGS.en.translatedBy;

  return (
    <div className={cn("mt-2.5", className)}>
      <div className="relative">
        {/* Formatted only once it is open.
        
            A clamped body cannot be rendered as blocks — a heading and a list
            do not clamp to two lines the way a paragraph does — and rendering
            the Markdown source instead would put literal ** and ## in the
            preview. So the collapsed state shows the words with the marks
            taken off, and expanding swaps in the real thing. Text with no
            formatting takes the same path it always did. */}
        {!clamped && formatted ? (
          <MarkdownView text={display} hashtags className="text-[15px] leading-[1.45] text-ink" />
        ) : (
          <p
            ref={bodyRef}
            className={cn(
              // 1.45 rather than leading-relaxed's 1.625 — LinkedIn sets body at
              // 14/20 (1.43), and the looser leading was part of what made these
              // cards feel padded out.
              "text-[15px] leading-[1.45] whitespace-pre-wrap text-ink",
              clamped && "line-clamp-2",
            )}
          >
            <LinkifiedText text={formatted ? preview : display} />
          </p>
        )}
        {clamped && overflows && (
          // Sits on the end of the second line, over a short fade of the card
          // colour, so the label reads as part of the sentence — LinkedIn's
          // "…more" rather than a button parked underneath the paragraph.
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className={cn(
              "absolute right-0 bottom-0 pl-8",
              "bg-gradient-to-r from-transparent via-card via-25% to-card",
              "text-[15px] leading-[1.45] text-ink-3 transition-colors hover:text-ink",
            )}
          >
            …<span className="ml-1">more</span>
          </button>
        )}
      </div>

      {showTranslated && translated && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] font-semibold text-ai">
          <Sparkles className="size-3 shrink-0" />
          <span>{translatedByLabel}</span>
          {source !== "unknown" && source !== nativeLang && (
            <span className="font-medium text-ink-3">
              · {fromLabel} → {toEn}
            </span>
          )}
        </p>
      )}

      {error && <p className="mt-1 text-[11px] font-medium text-danger">{error}</p>}

      {((collapsible && expanded && overflows) || canTranslate) && (
        /* "Show less" and Translate share one row. Stacked as two bare inline
           buttons they ran into each other on one line ("Show lessTranslate"),
           so they sit in a flex row with a gap and a middle dot between them.
           "Show less" stays on its own row under the body rather than tucked
           against the last word, because the end of an expanded post lands
           anywhere and a control that moves around is one you have to hunt for. */
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          {collapsible && expanded && overflows && (
            <button
              type="button"
              onClick={() => setExpanded(false)}
              className="text-[13px] font-semibold text-ink-3 transition-colors hover:text-ink"
            >
              Show less
            </button>
          )}
          {collapsible && expanded && overflows && canTranslate && (
            <span aria-hidden className="text-[13px] text-ink-3">
              ·
            </span>
          )}
          {canTranslate && (
            <button
              type="button"
              onClick={() => {
                if (showTranslated) {
                  setShowTranslated(false);
                  return;
                }
                void runTranslate();
              }}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-md text-[12.5px] font-semibold text-brand transition hover:underline disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" />
                  Translating…
                </>
              ) : showTranslated ? (
                <>
                  <Globe className="size-3.5" />
                  {seeOriginalLabel}
                </>
              ) : (
                <>
                  <Globe className="size-3.5" />
                  {translateLabel}
                  <span className="font-medium text-ink-3">· {toNative}</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
