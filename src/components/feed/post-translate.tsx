"use client";

import { useEffect, useRef, useState } from "react";
import { Globe, Loader2, Sparkles } from "lucide-react";
import { nativeLangNative, STRINGS, type LocaleId, type NativeLangId } from "@/lib/i18n";
import {
  detectLang,
  needsTranslation,
  SOURCE_LANG_LABEL,
  translatePost,
  type DetectedLang,
} from "@/lib/translate";
import { useStore } from "@/lib/store";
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
}: {
  text: string;
  className?: string;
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
    <div className={cn("mt-3", className)}>
      <p className="text-[15px] leading-relaxed whitespace-pre-wrap text-ink">{display}</p>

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
          className="mt-1.5 inline-flex items-center gap-1.5 rounded-md text-[12.5px] font-semibold text-brand transition hover:underline disabled:opacity-60"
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
  );
}
