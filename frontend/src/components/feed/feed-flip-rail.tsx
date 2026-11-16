"use client";

import { useSurfaces } from "@/lib/surfaces";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ExternalLink,
  GraduationCap,
  Layout,
  Play,
  Sparkles,
  UsersRound,
} from "@/components/ui/icons";
import {
  enabledFlipCards,
  isExternalHref,
  isSurfaceEnabled,
  SHOWCASE_CARD,
  type FeedFlipCard,
  type FlipLinkKind,
} from "@/lib/feed-promo";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const KIND_ICON: Record<FlipLinkKind, typeof Layout> = {
  page: Layout,
  blog: BookOpen,
  video: Play,
  event: CalendarDays,
  community: UsersRound,
  learning: GraduationCap,
  external: ExternalLink,
};

/** One card size on every surface — 280×168, 5:3. */
const CARD_W = SHOWCASE_CARD.w;
const CARD_H = SHOWCASE_CARD.h;
const GAP = SHOWCASE_CARD.gap;
const STEP = CARD_W + GAP;

/** Slow news-crawl speeds (px / second). */
const SPEED_MIN = 14;
const SPEED_MAX = 36;
const SPEED_DEFAULT = 22;

/**
 * Soft news-ticker rail — slow continuous crawl with wide gaps.
 * Pauses on hover; click-drag for precise scrub; tap to flip.
 */
export function FeedFlipRail() {
  const promo = useStore((s) => s.feedPromo);
  const profile = useStore((s) => s.userProfile);
  const userLevel = profile?.uniklifeJourney || null;

  // Distinguish "mobile web" (< 640px) from "desktop" so the admin's
  // per-surface visibility toggles apply to the right browser width.
  const [vpMobile, setVpMobile] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setVpMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const { communities: communitiesOn } = useSurfaces();
  /* A promo card pointing into the held-back Communities section is dropped
     while surface.communities is off. Judged by where the card actually links,
     not its linkKind label: cards cloned from an old community card kept
     linkKind "community" while linking to /learning or /directory, and were
     silently hidden — two of three published cards vanished from the rail. */
  const cards = enabledFlipCards(promo, {
    platform: vpMobile ? "mobileWeb" : "desktop",
    userLevel,
  }).filter(
    (c) => communitiesOn || !(c.href || "").startsWith("/communit"),
  );

  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [autoFlipId, setAutoFlipId] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  const offsetRef = useRef(0);
  const hoveringRef = useRef(false);
  const draggingRef = useRef(false);
  const dragStartX = useRef(0);
  const dragStartOffset = useRef(0);
  const dragMoved = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastTs = useRef<number | null>(null);
  const loopWidthRef = useRef(1);
  const pauseUntilRef = useRef(0);
  const stepPxRef = useRef(STEP);
  const movedInStepRef = useRef(0);

  /* Loop only when the cards overflow the rail. With one or two cards the old
     code still repeated them 3–4 times to feed the endless crawl, so a single
     promo showed as a row of identical posters. Cards that fit are shown once
     and stand still; the mobile app already behaved this way. */
  const railRef = useRef<HTMLDivElement>(null);
  const [railW, setRailW] = useState(0);
  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const measure = () => setRailW(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cards.length]);
  const loops = railW > 0 && cards.length * STEP > railW;

  const strip = useMemo(() => {
    if (cards.length === 0) return [];
    if (!loops) return cards.map((c) => ({ ...c, _key: c.id }));
    const sets = cards.length < 3 ? 4 : 3;
    return Array.from({ length: sets }, (_, s) =>
      cards.map((c) => ({ ...c, _key: `${c.id}__${s}` })),
    ).flat();
  }, [cards, loops]);

  const loopWidth = useMemo(() => {
    if (cards.length === 0) return 1;
    return Math.max(1, cards.length * STEP);
  }, [cards.length]);

  useEffect(() => {
    loopWidthRef.current = loopWidth;
    stepPxRef.current = STEP;
  }, [loopWidth]);

  const normalize = useCallback((v: number) => {
    const w = loopWidthRef.current;
    let x = v % w;
    if (x > 0) x -= w;
    if (x <= -w) x += w;
    return x;
  }, []);

  const applyOffset = useCallback(
    (v: number) => {
      const n = normalize(v);
      offsetRef.current = n;
      setOffset(n);
    },
    [normalize],
  );

  /**
   * News-style motion: slow smooth crawl, then a short rest every card width
   * so the eye can settle — not a frantic marquee.
   */
  useEffect(() => {
    if (!promo.enabled || cards.length === 0 || promo.autoplayMs <= 0 || !loops) return;

    // Map admin autoplayMs → speed (higher ms = slower crawl)
    // 9000ms → SPEED_MIN, 2500ms → SPEED_MAX
    const t = Math.min(9000, Math.max(2500, promo.autoplayMs));
    const ratio = (9000 - t) / (9000 - 2500);
    const pxPerSec = SPEED_MIN + (SPEED_MAX - SPEED_MIN) * ratio;
    // Bias slower than the linear map for a calmer default
    const speed = Math.min(SPEED_MAX, Math.max(SPEED_MIN, pxPerSec * 0.85 || SPEED_DEFAULT));
    const pxPerMs = speed / 1000;
    const restMs = Math.min(1800, Math.max(700, promo.autoplayMs * 0.22));

    const tick = (ts: number) => {
      if (lastTs.current == null) lastTs.current = ts;
      const dt = Math.min(48, ts - lastTs.current); // cap spikes for smoothness
      lastTs.current = ts;

      if (!hoveringRef.current && !draggingRef.current) {
        if (ts < pauseUntilRef.current) {
          // resting between card steps
        } else {
          const delta = pxPerMs * dt;
          applyOffset(offsetRef.current - delta);
          movedInStepRef.current += delta;
          // Soft gap: pause after each card-width of travel
          if (movedInStepRef.current >= stepPxRef.current) {
            movedInStepRef.current = 0;
            pauseUntilRef.current = ts + restMs;
          }
        }
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      lastTs.current = null;
      movedInStepRef.current = 0;
      pauseUntilRef.current = 0;
    };
  }, [promo.enabled, promo.autoplayMs, cards.length, applyOffset, loops]);

  // Auto-flip only while auto-scrolling (not when user is on the rail)
  useEffect(() => {
    if (!promo.enabled || !promo.autoFlip || cards.length === 0) {
      setAutoFlipId(null);
      return;
    }
    /* Plain-image cards can't flip, so they'd spend a rotation slot doing
       nothing — the teaser only cycles the cards that have a back. */
    const flippable = cards.filter((c) => c.overlay);
    if (flippable.length === 0) {
      setAutoFlipId(null);
      return;
    }
    let i = 0;
    const t = window.setInterval(() => {
      if (hoveringRef.current || draggingRef.current) {
        setAutoFlipId(null);
        return;
      }
      const id = flippable[i % flippable.length]?.id ?? null;
      setAutoFlipId(id);
      window.setTimeout(() => setAutoFlipId(null), 1400);
      i += 1;
    }, Math.max(3200, promo.autoplayMs || 4500));
    return () => window.clearInterval(t);
  }, [promo.enabled, promo.autoFlip, promo.autoplayMs, cards]);

  function onPointerDown(e: React.PointerEvent) {
    // Only primary button / touch
    if (!loops) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    draggingRef.current = true;
    setDragging(true);
    dragStartX.current = e.clientX;
    dragStartOffset.current = offsetRef.current;
    dragMoved.current = false;
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!draggingRef.current) return;
    const dx = e.clientX - dragStartX.current;
    if (Math.abs(dx) > 4) dragMoved.current = true;
    // 1:1: drag right → content moves right (positive offset)
    applyOffset(dragStartOffset.current + dx);
  }

  function onPointerUp(e: React.PointerEvent) {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setDragging(false);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  }

  function onCardClick(baseId: string) {
    // Only flip if this was a click, not a drag
    if (dragMoved.current) return;
    setFlipped((f) => ({ ...f, [baseId]: !f[baseId] }));
  }

  if (cards.length === 0) return null;
  if (!isSurfaceEnabled(promo, vpMobile ? "mobileWeb" : "desktop")) return null;

  return (
    <section
      className="feed-flip-rail relative overflow-hidden rounded-[18px] border border-line bg-gradient-to-br from-card via-card to-brand/[0.035] py-3 sm:py-4"
      onMouseEnter={() => {
        hoveringRef.current = true;
      }}
      onMouseLeave={() => {
        hoveringRef.current = false;
        draggingRef.current = false;
        setDragging(false);
      }}
      aria-label="Featured showcase"
    >
      <div
        className="pointer-events-none absolute -top-16 -right-10 size-40 rounded-full bg-brand/12 blur-3xl"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -bottom-20 -left-10 size-44 rounded-full bg-ai/8 blur-3xl"
        aria-hidden
      />

      <div className="relative mb-3 px-3 sm:px-4">
        <p className="flex items-center gap-1.5 text-sm font-bold text-ink sm:text-[15px]">
          <Sparkles className="size-4 shrink-0 text-brand animate-twinkle" />
          Discover what&apos;s moving on Uniklife
        </p>
      </div>

      <div
        ref={railRef}
        className={cn(
          "relative touch-pan-y overflow-hidden select-none",
          loops && (dragging ? "cursor-grabbing" : "cursor-grab"),
        )}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <div
          className="flex w-max gap-7 will-change-transform px-3 sm:px-4"
          style={{
            transform: `translate3d(${loops ? offset : 0}px, 0, 0)`,
            // No CSS transition on auto-scroll (rAF is already smooth);
            // only avoid lag while dragging.
            transition: "none",
          }}
        >
          {strip.map((card) => {
            const baseId = card.id;
            const isFlipped = !!flipped[baseId] || autoFlipId === baseId;
            return (
              <FlipCard
                key={card._key}
                card={card}
                flipped={isFlipped}
                onToggleFlip={() => onCardClick(baseId)}
                guardClick={(e) => {
                  if (dragMoved.current) e.preventDefault();
                }}
              />
            );
          })}
        </div>
      </div>
    </section>
  );
}

function FlipCard({
  card,
  flipped,
  onToggleFlip,
  guardClick,
}: {
  card: FeedFlipCard;
  flipped: boolean;
  onToggleFlip: () => void;
  /** Cancels a click that was really the tail of a drag-scrub. */
  guardClick: (e: React.MouseEvent) => void;
}) {
  const Icon = KIND_ICON[card.linkKind] ?? Layout;
  const external = isExternalHref(card.href);
  const href = card.href || "#";

  /**
   * Overlay off: the artwork IS the card. No badge, no title layer, no flip —
   * designed posters carry their own typography, and the gradient + white text
   * fought it. The whole face is the link instead, guarded the same way the
   * flip is so a drag-scrub that ends on a card doesn't navigate.
   */
  if (!card.overlay) {
    const face = (
      <span
        className="absolute inset-0 overflow-hidden rounded-2xl border border-white/10 shadow-lift"
        style={{
          backgroundImage: card.imageUrl
            ? `url(${card.imageUrl})`
            : `linear-gradient(145deg, ${card.accent} 0%, color-mix(in srgb, ${card.accent} 35%, #09090b) 100%)`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
        aria-hidden
      />
    );
    const cls = cn(
      "relative block size-full rounded-2xl",
      "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
    );
    return (
      <div
        className="feed-flip-card group relative shrink-0"
        style={{ width: CARD_W, height: CARD_H }}
      >
        {external ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={card.title || "Open"}
            draggable={false}
            onClick={guardClick}
            className={cls}
          >
            {face}
          </a>
        ) : (
          <Link href={href} aria-label={card.title || "Open"} draggable={false} onClick={guardClick} className={cls}>
            {face}
          </Link>
        )}
      </div>
    );
  }

  return (
    <div
      className="feed-flip-card group relative shrink-0 perspective-[1200px]"
      style={{ width: CARD_W, height: CARD_H }}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleFlip();
        }}
        aria-label={flipped ? `Show front of ${card.title}` : `Flip ${card.title}`}
        className={cn(
          "relative size-full rounded-2xl text-left transition-transform duration-700 [transform-style:preserve-3d]",
          flipped && "[transform:rotateY(180deg)]",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50",
        )}
      >
        <div
          className="absolute inset-0 overflow-hidden rounded-2xl border border-white/10 shadow-lift [backface-visibility:hidden]"
          style={{
            backgroundImage: card.imageUrl
              ? `linear-gradient(160deg, rgba(9,9,11,.15) 0%, rgba(9,9,11,.78) 70%), url(${card.imageUrl})`
              : `linear-gradient(145deg, ${card.accent} 0%, color-mix(in srgb, ${card.accent} 35%, #09090b) 55%, #09090b 100%)`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="relative flex h-full flex-col justify-between p-4">
            <div className="flex items-start justify-between gap-2">
              <span
                className="rounded-full px-2 py-0.5 text-[9px] font-extrabold tracking-wider text-white uppercase backdrop-blur-md"
                style={{
                  backgroundColor: "rgba(0,0,0,0.35)",
                  boxShadow: `0 0 0 1px ${card.accent}55`,
                }}
              >
                {card.badge || card.linkKind}
              </span>
              <span className="flex size-8 items-center justify-center rounded-xl bg-white/15 text-white backdrop-blur-md">
                <Icon className="size-4" />
              </span>
            </div>
            <div>
              <p className="text-lg font-extrabold leading-tight tracking-tight text-white sm:text-xl">
                {card.title}
              </p>
              <p className="mt-1 text-[12px] font-medium text-white/80">{card.subtitle}</p>
              <p className="mt-3 text-[10px] font-semibold tracking-wide text-white/55 uppercase">
                Tap to flip
              </p>
            </div>
          </div>
        </div>

        <div className="absolute inset-0 flex flex-col overflow-hidden rounded-2xl border border-line bg-card p-4 shadow-lift [backface-visibility:hidden] [transform:rotateY(180deg)]">
          <div className="mb-2 h-1 w-10 rounded-full" style={{ backgroundColor: card.accent }} />
          <p className="text-[13px] font-extrabold text-ink">{card.title}</p>
          <p className="mt-2 flex-1 text-[12px] leading-relaxed text-ink-2">{card.backText}</p>
          <div className="mt-3 flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            {external ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-[12px] font-bold text-white transition hover:brightness-110"
                style={{ backgroundColor: card.accent }}
              >
                {card.ctaLabel}
                <ArrowUpRight className="size-3.5" />
              </a>
            ) : (
              <Link
                href={href}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-[12px] font-bold text-white transition hover:brightness-110"
                style={{ backgroundColor: card.accent }}
              >
                {card.ctaLabel}
                <ArrowUpRight className="size-3.5" />
              </Link>
            )}
          </div>
        </div>
      </button>
    </div>
  );
}
