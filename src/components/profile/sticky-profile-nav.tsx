"use client";

/**
 * The profile's section bar — pinned under the app header, with the identity
 * shrinking into it as the hero scrolls away.
 *
 * The effect it is built around: while the hero is on screen the bar is just
 * tabs; once the hero leaves, a small avatar and name slide in from the left,
 * so the big identity above reads as having collapsed up into the bar. Scroll
 * back and it slides out again.
 *
 * WHY THE MINI IDENTITY IS A GRID AND NOT A WIDTH.
 * Fading it in over the tabs would overlap them; giving it width on appearance
 * would shove the tabs sideways in one frame. It sits in a grid column that
 * animates 0fr → 1fr, which is the one way to transition to intrinsic width —
 * so the tabs are pushed along smoothly instead of jumping, and nothing
 * reserves space while it is hidden.
 *
 * WHY NO SCROLL LISTENER.
 * Pinning is `position: sticky`, and both the hero trigger and the scroll-spy
 * are IntersectionObservers. A scroll handler would run on every frame of every
 * scroll to answer a question that fires twice a page.
 *
 * Offsets come from the two CSS variables below rather than repeated magic
 * numbers, because three things have to agree: where the bar pins, where an
 * anchored section stops, and where scroll-spy considers a section "current".
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

/**
 * App header height, for the scroll-spy's root margin.
 *
 * Read from --topbar-h at runtime rather than written down, because it was
 * written down as 3.5rem and then the bar grew to 5rem: the bar itself is
 * pinned by CSS (`--ub-sticky-top`) and moved correctly, while this constant
 * stayed behind and threw the section highlighting off by the difference.
 *
 * The literal is the SSR fallback only — on the server there is no computed
 * style to read, and 3.5rem is the phone value, where the spy runs against a
 * header that slides away anyway.
 */
export const PROFILE_HEADER_OFFSET = "3.5rem";

function headerOffsetPx(): number {
  if (typeof window === "undefined") return remToPx(PROFILE_HEADER_OFFSET);
  const v = getComputedStyle(document.documentElement)
    .getPropertyValue("--topbar-h")
    .trim();
  if (!v) return remToPx(PROFILE_HEADER_OFFSET);
  // --topbar-h is a rem on desktop and a calc() with a safe-area inset on
  // phones; the computed value resolves both to pixels for us.
  const px = Number.parseFloat(v);
  if (!Number.isFinite(px)) return remToPx(PROFILE_HEADER_OFFSET);
  return v.endsWith("rem") ? remToPx(v) : px;
}
/** The sticky bar's own height — anchored sections must clear both. */
export const PROFILE_BAR_HEIGHT = "3.25rem";

export type ProfileSection = { id: string; label: string; badge?: number };

/**
 * Watch the hero and report once it has scrolled out of view.
 *
 * A slice off the bottom of the hero is enough — waiting for the whole thing
 * to leave means the bar sits empty through a long scroll, and triggering the
 * instant its bottom edge moves means it flickers on a small nudge.
 */
export function useHeroPassed() {
  const [passed, setPassed] = useState(false);
  /**
   * A callback ref, not a RefObject.
   *
   * The profile renders a spinner until it has data, so on first mount the
   * hero is not in the tree at all. With a RefObject the effect ran once
   * against `null`, bailed, and never ran again — a ref object's identity
   * never changes, so nothing told it the element had since appeared. The
   * observer was never attached and the identity never slid in.
   *
   * A callback ref is called with the node the moment it mounts, which is the
   * signal that was missing.
   */
  const [node, setNode] = useState<HTMLElement | null>(null);
  const ref = useCallback((el: HTMLElement | null) => setNode(el), []);

  useEffect(() => {
    const el = node;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setPassed(!entry.isIntersecting),
      {
        /* The trigger line sits just under the header, so the identity
           appears exactly as the hero passes behind it. Pixels, not rem —
           rootMargin only accepts px or %, and a rem value throws rather than
           being ignored. */
        rootMargin: `${-headerOffsetPx()}px 0px 0px 0px`,
        threshold: 0,
      },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [node]);

  return { ref, passed };
}

/**
 * Which section is currently under the bar.
 *
 * Deliberately not "the last entry that reported isIntersecting": on a tall
 * page several sections intersect at once and that answer depends on callback
 * order, which is how scroll-spies end up highlighting the wrong tab halfway
 * down. Every visible section's real position is measured and the topmost one
 * that has reached the bar wins.
 */
export function useScrollSpy(ids: string[], enabled = true): string {
  const [active, setActive] = useState(ids[0] ?? "");

  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const els = ids
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => !!el);
    if (!els.length) return;

    const pick = () => {
      const line =
        headerOffsetPx() + remToPx(PROFILE_BAR_HEIGHT) + 8;
      let current = els[0];
      for (const el of els) {
        // The last section whose top has crossed the bar is the one being read.
        if (el.getBoundingClientRect().top <= line) current = el;
      }
      /* Bottom of the page: the final section may be too short to ever reach
         the line, so nothing would highlight it. If we are at the end, it is
         what the reader is looking at. */
      const atEnd =
        window.innerHeight + window.scrollY >= document.body.scrollHeight - 2;
      setActive(atEnd ? els[els.length - 1].id : current.id);
    };

    /* The observer is the trigger; the measurement above is the answer. This
       keeps the per-frame cost at zero while scrolling through the middle of a
       section, and only measures when a boundary is actually crossed. */
    const obs = new IntersectionObserver(pick, {
      // Pixels, not rem — see the note in useHeroPassed.
      rootMargin: `${-headerOffsetPx()}px 0px 0px 0px`,
      threshold: [0, 0.25, 0.5, 0.75, 1],
    });
    for (const el of els) obs.observe(el);
    pick();

    /* Reaching the very bottom is not a boundary crossing, so it needs its own
       signal. Passive, and it only ever calls the same cheap measurement. */
    window.addEventListener("scroll", pick, { passive: true });
    window.addEventListener("resize", pick);
    return () => {
      obs.disconnect();
      window.removeEventListener("scroll", pick);
      window.removeEventListener("resize", pick);
    };
  }, [ids, enabled]);

  return active;
}

function remToPx(rem: string): number {
  const n = parseFloat(rem);
  if (!Number.isFinite(n)) return 0;
  const root =
    typeof window === "undefined"
      ? 16
      : parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  return n * root;
}

export function StickyProfileNav({
  sections,
  activeId,
  onSelect,
  name,
  avatarUrl,
  subtitle,
  showIdentity,
  className,
}: {
  sections: ProfileSection[];
  activeId: string;
  /** Called with the section id. Anchored pages may leave this undefined. */
  onSelect?: (id: string) => void;
  name: string;
  avatarUrl?: string | null;
  subtitle?: string;
  /** True once the hero has scrolled away. */
  showIdentity: boolean;
  className?: string;
}) {
  const railRef = useRef<HTMLDivElement>(null);
  /** Which edges have more tabs beyond them — drives the fade + arrows. */
  const [overflow, setOverflow] = useState({ left: false, right: false });

  const measure = useCallback(() => {
    const rail = railRef.current;
    if (!rail) return;
    const max = rail.scrollWidth - rail.clientWidth;
    setOverflow({
      left: rail.scrollLeft > 2,
      right: rail.scrollLeft < max - 2,
    });
  }, []);

  /**
   * Keep the active tab in view.
   *
   * `scrollLeft` rather than `scrollIntoView`: the latter walks up the tree and
   * will scroll the PAGE as well as the rail, which on a bar that is itself
   * sticky produces a visible jolt. This moves the rail and nothing else.
   */
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const el = rail.querySelector<HTMLElement>(`[data-tab="${activeId}"]`);
    if (!el) {
      measure();
      return;
    }
    const pad = 12;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    const viewLeft = rail.scrollLeft;
    const viewRight = viewLeft + rail.clientWidth;

    let next = viewLeft;
    if (left < viewLeft + pad) next = left - pad;
    else if (right > viewRight - pad) next = right - rail.clientWidth + pad;

    if (Math.abs(next - viewLeft) > 1) {
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      rail.scrollTo({ left: next, behavior: reduced ? "auto" : "smooth" });
    }
    /* After the scroll settles, and immediately, so the edge affordances are
       right whether or not anything moved. */
    measure();
    const t = setTimeout(measure, 320);
    return () => clearTimeout(t);
  }, [activeId, measure]);

  /* Tab set and container width both change what is reachable. */
  useEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    measure();
    const ro =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(rail);
    return () => ro?.disconnect();
  }, [measure, sections.length]);

  /** Nudge by most of a screenful, the way a carousel arrow should behave. */
  const nudge = (dir: -1 | 1) => {
    const rail = railRef.current;
    if (!rail) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rail.scrollBy({
      left: dir * Math.max(120, rail.clientWidth * 0.7),
      behavior: reduced ? "auto" : "smooth",
    });
  };

  return (
    /* `top` lives in globals.css, not here: it differs between phone and
       desktop because the app header is fixed-and-hiding on one and sticky on
       the other, and an inline style cannot carry a media query. */
    <div className={cn("ub-profile-nav z-30", className)}>
      <div className="flex items-center gap-2 rounded-2xl border border-line bg-card/92 px-1.5 py-1.5 shadow-soft backdrop-blur-xl">
        {/* Mini identity — 0fr → 1fr so the tabs are pushed, never jumped. */}
        <div
          className={cn(
            "ub-profile-mini grid shrink-0",
            showIdentity ? "ub-profile-mini--in" : "ub-profile-mini--out",
          )}
          aria-hidden={!showIdentity}
        >
          <div className="overflow-hidden">
            <div className="ub-profile-mini-inner flex items-center gap-2 pr-1 pl-1">
              {/* On a phone the identity is the avatar and nothing else.
                  The name cost ~110px of a ~390px bar, which left the tabs
                  permanently mid-scrolled with a clipped word at each end —
                  the bar read as broken rather than scrollable. The face still
                  says whose profile this is; the name is on screen anyway the
                  moment you scroll back up. */}
              <Avatar name={name} src={avatarUrl} size={28} />
              <span className="hidden min-w-0 sm:block">
                <span className="block max-w-[9rem] truncate text-[12.5px] leading-tight font-bold text-ink">
                  {name}
                </span>
                {subtitle ? (
                  <span className="block max-w-[9rem] truncate text-[10.5px] leading-tight text-ink-3">
                    {subtitle}
                  </span>
                ) : null}
              </span>
              <span className="h-6 w-px shrink-0 bg-line" aria-hidden />
            </div>
          </div>
        </div>

        {/* The rail, with edge affordances.
            A clipped tab with no fade reads as a broken layout rather than as
            "there is more this way" — which is exactly how "Posts" looked cut
            in half. The fade says there is more; the arrow gives a pointer and
            keyboard user a way to get there, and both appear only on the side
            that actually has something beyond the edge. */}
        <div className="relative min-w-0 flex-1">
          {overflow.left && (
            <>
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-card to-transparent"
              />
              <button
                type="button"
                onClick={() => nudge(-1)}
                aria-label="Scroll sections left"
                className="absolute top-1/2 left-0 z-20 hidden size-6 -translate-y-1/2 items-center justify-center rounded-full bg-card text-ink-2 shadow-soft ring-1 ring-line transition hover:text-ink sm:flex"
              >
                <ChevronLeft className="size-3.5" />
              </button>
            </>
          )}
          {overflow.right && (
            <>
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-card to-transparent"
              />
              <button
                type="button"
                onClick={() => nudge(1)}
                aria-label="Scroll sections right"
                className="absolute top-1/2 right-0 z-20 hidden size-6 -translate-y-1/2 items-center justify-center rounded-full bg-card text-ink-2 shadow-soft ring-1 ring-line transition hover:text-ink sm:flex"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </>
          )}
        <div
          ref={railRef}
          role="tablist"
          aria-label="Profile sections"
          onScroll={measure}
          className="scrollbar-none -mx-0.5 flex gap-0.5 overflow-x-auto px-0.5"
        >
          {sections.map((s) => {
            const isActive = s.id === activeId;
            return (
              <a
                key={s.id}
                href={`#${s.id}`}
                role="tab"
                data-tab={s.id}
                aria-selected={isActive}
                onClick={(e) => {
                  if (!onSelect) return;
                  e.preventDefault();
                  onSelect(s.id);
                }}
                className={cn(
                  "seg-tab shrink-0 no-underline",
                  isActive ? "seg-tab-active" : "seg-tab-idle",
                )}
              >
                {s.label}
                {typeof s.badge === "number" && s.badge > 0 && (
                  <span
                    className={cn(
                      "ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums",
                      isActive ? "bg-ink/10 text-ink" : "bg-card-2 text-ink-2",
                    )}
                  >
                    {s.badge > 99 ? "99+" : s.badge}
                  </span>
                )}
              </a>
            );
          })}
        </div>
        </div>
      </div>
    </div>
  );
}
