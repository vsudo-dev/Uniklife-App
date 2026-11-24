"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight } from "@/components/ui/icons";
import {
  activeBannersFor,
  isExternalHref,
  SHOWCASE_BANNER,
  type FeedBanner,
} from "@/lib/feed-promo";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * Fixed promo strip / multi-banner carousel — gradient + type, or high-impact image artwork.
 * Filters dynamically by platform (Desktop vs Mobile Web) and user journey level (UBM, BOSS, MSGB, SIP).
 */
export function PromoBanner({
  placement,
  className,
}: {
  placement: "home" | "events" | "directory" | "learning";
  className?: string;
}) {
  const promo = useStore((s) => s.feedPromo);
  const profile = useStore((s) => s.userProfile);
  const userLevel = profile?.uniklifeJourney || null;

  // Viewport detection: desktop (≥ 640px) vs mobile web (< 640px)
  const [isMobileWeb, setIsMobileWeb] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobileWeb(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const eligibleBanners = activeBannersFor(promo, {
    placement,
    platform: isMobileWeb ? "mobileWeb" : "desktop",
    userLevel,
  });

  const [activeIdx, setActiveIdx] = useState(0);
  const hoveringRef = useRef(false);

  // Auto-advance if multiple banners exist
  useEffect(() => {
    if (eligibleBanners.length <= 1) return;
    const interval = setInterval(() => {
      if (!hoveringRef.current) {
        setActiveIdx((prev) => (prev + 1) % eligibleBanners.length);
      }
    }, 6000);
    return () => clearInterval(interval);
  }, [eligibleBanners.length]);

  if (eligibleBanners.length === 0) return null;

  // Clamp active index
  const safeIdx = Math.min(activeIdx, eligibleBanners.length - 1);
  const currentBanner = eligibleBanners[safeIdx] || eligibleBanners[0];

  return (
    <div
      className="relative w-full overflow-hidden rounded-2xl group"
      onMouseEnter={() => {
        hoveringRef.current = true;
      }}
      onMouseLeave={() => {
        hoveringRef.current = false;
      }}
    >
      <PromoBannerFace banner={currentBanner} className={className} />

      {/* Multi-banner Navigation Controls */}
      {eligibleBanners.length > 1 ? (
        <>
          {/* Previous / Next Arrows */}
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setActiveIdx((prev) => (prev - 1 + eligibleBanners.length) % eligibleBanners.length);
            }}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 z-10 flex size-7 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm opacity-0 group-hover:opacity-100 transition hover:bg-black/70"
            aria-label="Previous banner"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setActiveIdx((prev) => (prev + 1) % eligibleBanners.length);
            }}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 z-10 flex size-7 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm opacity-0 group-hover:opacity-100 transition hover:bg-black/70"
            aria-label="Next banner"
          >
            <ChevronRight className="size-4" />
          </button>

          {/* Indicator Dots */}
          <div className="absolute bottom-2.5 right-4 z-10 flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 backdrop-blur-sm">
            {eligibleBanners.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setActiveIdx(i);
                }}
                className={cn(
                  "size-1.5 rounded-full transition-all",
                  i === safeIdx ? "w-4 bg-white" : "bg-white/50 hover:bg-white/80",
                )}
                aria-label={`Go to banner ${i + 1}`}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

export function PromoBannerFace({
  banner,
  className,
}: {
  banner: FeedBanner;
  className?: string;
}) {
  const href = banner.href?.trim() || "/events";
  const external = isExternalHref(href);
  const isImageMode = banner.mode === "image" && !!banner.imageUrl.trim();
  const showOverlay = banner.mode === "design" || !!banner.overlay;

  const face = isImageMode ? (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={banner.imageUrl}
        alt={banner.title || "Promotion"}
        className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.01]"
      />
      {showOverlay ? (
        <>
          <div className="absolute inset-0 bg-gradient-to-r from-black/65 via-black/35 to-transparent" />
          <div className="relative z-[1] flex h-full min-w-0 flex-1 flex-col justify-center gap-1 pr-4">
            {banner.title ? (
              <p className="text-[17px] font-extrabold leading-tight tracking-tight text-white sm:text-[20px] drop-shadow">
                {banner.title}
              </p>
            ) : null}
            {banner.subtitle ? (
              <p className="line-clamp-2 text-[12px] font-medium text-white/90 sm:text-[13px] drop-shadow">
                {banner.subtitle}
              </p>
            ) : null}
          </div>
          {banner.ctaLabel ? (
            <span className="relative z-[1] inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-bold text-ink shadow">
              {banner.ctaLabel}
              <ArrowUpRight className="size-3.5" />
            </span>
          ) : null}
        </>
      ) : null}
    </>
  ) : (
    <>
      <div
        className="absolute inset-0"
        style={{
          background: `linear-gradient(105deg, ${banner.gradientFrom || "var(--brand)"} 0%, ${banner.gradientTo || "var(--launch)"} 100%)`,
        }}
      />
      {banner.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={banner.imageUrl}
          alt=""
          className="absolute inset-0 size-full object-cover opacity-35 mix-blend-overlay"
        />
      ) : null}
      <span
        className="pointer-events-none absolute -top-10 -right-8 size-40 rounded-full opacity-40 blur-3xl"
        style={{ backgroundColor: banner.gradientFrom || "var(--brand)" }}
        aria-hidden
      />
      <div className="relative z-[1] flex h-full min-w-0 flex-1 flex-col justify-center gap-1 pr-4">
        {banner.title ? (
          <p className="text-[17px] font-extrabold leading-tight tracking-tight text-white sm:text-[20px]">
            {banner.title}
          </p>
        ) : null}
        {banner.subtitle ? (
          <p className="line-clamp-2 text-[12px] font-medium text-white/80 sm:text-[13px]">
            {banner.subtitle}
          </p>
        ) : null}
      </div>
      {banner.ctaLabel ? (
        <span className="relative z-[1] inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3.5 py-1.5 text-[12px] font-bold text-ink">
          {banner.ctaLabel}
          <ArrowUpRight className="size-3.5" />
        </span>
      ) : null}
    </>
  );

  const cls = cn(
    "relative flex w-full items-center overflow-hidden rounded-2xl px-4 sm:px-5 transition",
    isImageMode && !showOverlay ? "p-0" : "gap-3",
    className,
  );

  /* Shape by ratio, not by a fixed height — see SHOWCASE_BANNER for why.
     The clamp keeps it sane at both extremes without letting either decide
     the crop at normal widths. */
  const style = {
    aspectRatio: SHOWCASE_BANNER.aspect,
    minHeight: SHOWCASE_BANNER.minH,
    maxHeight: SHOWCASE_BANNER.maxH,
  };

  if (external) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={cls} style={style}>
        {face}
      </a>
    );
  }
  return (
    <Link href={href} className={cls} style={style}>
      {face}
    </Link>
  );
}
