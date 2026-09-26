"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Megaphone, X } from "@/components/ui/icons";
import { getPublishedCms, type CmsDocument } from "@/lib/cms";
import { isExternalHref } from "@/lib/feed-promo";
import { cn } from "@/lib/utils";

const DISMISS_KEY = "unikbiz_cms_banner_dismissed";

/**
 * Home (and optional global) promo strip driven by published CMS banners
 * with meta.placement = "home".
 *
 * Dismiss is permanent (localStorage, keyed to the banner id) — once a user
 * closes a given banner it never returns, even after refresh or reopening the
 * tab. Publishing a NEW banner (new id) shows again, which is intended.
 */
export function SiteBanner({ className }: { className?: string }) {
  const [banner, setBanner] = useState<CmsDocument | null>(null);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await getPublishedCms("banner");
      if (!active) return;
      const home = data.find((b) => String(b.meta?.placement ?? "home") === "home") ?? data[0] ?? null;
      setBanner(home);
      if (home) {
        try {
          // Permanent per-banner dismiss (was sessionStorage — reappeared on
          // tab close). Migrate any legacy session flag over.
          const legacy = window.sessionStorage.getItem(DISMISS_KEY);
          if (legacy && !window.localStorage.getItem(DISMISS_KEY)) {
            window.localStorage.setItem(DISMISS_KEY, legacy);
            window.sessionStorage.removeItem(DISMISS_KEY);
          }
          const id = window.localStorage.getItem(DISMISS_KEY);
          setDismissed(id === home.id);
        } catch {
          setDismissed(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!banner || dismissed) return null;

  const href = banner.href || "/explore";
  const external = isExternalHref(href);
  const cta = banner.cta_label || "Open";

  function dismiss() {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, banner!.id);
    } catch {
      /* ignore */
    }
  }

  const inner = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand/15 text-brand">
        <Megaphone className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-bold leading-snug">{banner.title}</span>
        {banner.summary ? (
          <span className="block text-[11px] text-ink-2">{banner.summary}</span>
        ) : null}
      </span>
      <span className="shrink-0 rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-bold text-white">
        {cta}
      </span>
    </>
  );

  return (
    <div
      className={cn(
        "relative flex items-center gap-3 rounded-2xl border border-brand/20 bg-brand/5 px-3 py-2.5 pr-10",
        className,
      )}
    >
      {external ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-3">
          {inner}
        </a>
      ) : (
        <Link href={href} className="flex min-w-0 flex-1 items-center gap-3">
          {inner}
        </Link>
      )}
      <button
        type="button"
        onClick={dismiss}
        /* 44px tap target (was a 22px icon-only hit box). */
        className="absolute top-1 right-1 flex size-11 items-center justify-center rounded-md text-ink-3 transition hover:bg-card hover:text-ink"
        aria-label="Dismiss banner"
      >
        <X className="size-3.5" />
      </button>
    </div>
  );
}
