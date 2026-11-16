"use client";

import { useSurfaces } from "@/lib/surfaces";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import type { LucideIcon } from "@/components/ui/icons";
import {
  BadgeCheck,
  Building2,
  CalendarDays,
  Sparkles,
  Users,
} from "@/components/ui/icons";
import { Wordmark } from "@/components/layout/logo";
import {
  buildAuthHeroLines,
  DISTRICT_LINKS,
  fetchAuthShowcase,
  formatCount,
  MAP_HUBS,
  matchHub,
  NETWORK_CITY_IDS,
  NETWORK_PATHS,
  REGION_VIEW,
  type AuthHubCard,
  type AuthShowcase,
  type AuthStat,
} from "@/lib/auth-showcase";
import { cn } from "@/lib/utils";

const BRAND = "var(--color-brand, #2563EB)";
const NETWORK_SET = new Set<string>(NETWORK_CITY_IDS);

/**
 * The region map is the India silhouette's 0–1000 grid cropped to ~3.8x, so
 * every radius, stroke and label size is authored at full-map scale and scaled
 * down by U — that keeps the pins rendering at the pixel sizes they were tuned
 * at, whichever map the overlay sits on.
 */
const U = REGION_VIEW.w / 1000;
const VIEW_BOX = `${REGION_VIEW.x} ${REGION_VIEW.y} ${REGION_VIEW.w} ${REGION_VIEW.h}`;
/** Labels east of this flip to the left so they stay inside the frame. */
const LABEL_FLIP_X = REGION_VIEW.x + REGION_VIEW.w * 0.72;

/** Letterboxing of the contained map inside its stage box, in CSS pixels. */
type StageFit = { scale: number; offsetX: number; offsetY: number; width: number; height: number };

/** Hub card width (w-[13.5rem]) — needed to clamp it inside the stage. */
const CARD_W = 216;
const CARD_GAP = 12;

const KIND_UI: Record<
  AuthHubCard["kind"],
  { icon: LucideIcon; iconClass: string }
> = {
  business: { icon: BadgeCheck, iconClass: "text-success" },
  community: { icon: Users, iconClass: "text-community" },
  event: { icon: CalendarDays, iconClass: "text-events" },
  network: { icon: Sparkles, iconClass: "text-ai" },
};

function useAuthShowcase() {
  const [data, setData] = useState<AuthShowcase | null>(null);

  useEffect(() => {
    let active = true;
    void fetchAuthShowcase().then((s) => {
      if (active) setData(s);
    });
    return () => {
      active = false;
    };
  }, []);

  return data;
}

function StatsRow({
  stats,
  loaded,
  dense,
}: {
  stats: AuthStat[];
  loaded: boolean;
  dense?: boolean;
}) {
  return (
    <div
      className={cn(
        dense
          ? "mt-4 grid grid-cols-4 gap-2 rounded-2xl border border-line/70 bg-card/60 p-3 backdrop-blur-md sm:p-3.5"
          : "mt-8 grid grid-cols-2 gap-4 border-t border-line/60 pt-6 sm:grid-cols-4 xl:mt-9",
      )}
    >
      {stats.map((s) => (
        <div key={s.key} className={cn(dense && "min-w-0 text-center")}>
          <p
            className={cn(
              "font-extrabold tabular-nums tracking-tight",
              dense ? "truncate text-[13px] sm:text-sm" : "text-base xl:text-lg",
              !loaded && "animate-pulse text-ink-3",
            )}
          >
            {loaded ? formatCount(s.value) : "—"}
          </p>
          <p className={cn("text-ink-3", dense ? "truncate text-[9px] sm:text-[10px]" : "text-[10px]")}>
            {s.label}
          </p>
        </div>
      ))}
    </div>
  );
}

/**
 * Telangana + Andhra Pradesh, zoomed to district level.
 * · Both states in full (object-contain, no crop), neighbours as faint context
 * · A pin for every district, wired into its neighbours (DISTRICT_LINKS)
 * · Always-on nodes + animated trade corridors between the business centres
 */
function RegionNetwork({
  className,
  showLabels = true,
  dim = false,
  interactive = false,
  float = false,
  activeId,
  onActiveChange,
  hubCards,
  activeCityNames,
}: {
  className?: string;
  showLabels?: boolean;
  dim?: boolean;
  interactive?: boolean;
  /** Slow 22s float (desktop hero map) */
  float?: boolean;
  activeId?: string | null;
  onActiveChange?: (id: string | null) => void;
  hubCards: AuthHubCard[];
  activeCityNames: string[];
}) {
  const uid = useId();
  const cardByHub = useMemo(() => {
    const m = new Map<string, AuthHubCard>();
    for (const h of hubCards) {
      if (!m.has(h.hubId)) m.set(h.hubId, h);
    }
    return m;
  }, [hubCards]);

  const liveHubIds = useMemo(() => {
    const set = new Set<string>(NETWORK_SET);
    for (const h of hubCards) set.add(h.hubId);
    for (const city of activeCityNames) {
      const hub = matchHub(city);
      if (hub) set.add(hub.id);
    }
    return set;
  }, [hubCards, activeCityNames]);

  const hubById = useMemo(() => {
    const m = new Map(MAP_HUBS.map((h) => [h.id, h]));
    return m;
  }, []);

  const activeCard = activeId ? cardByHub.get(activeId) : null;
  const activeHub = activeId ? hubById.get(activeId) : null;

  /**
   * object-contain letterboxes the map inside the stage, so hub cards are
   * placed off the measured fit rather than off percentages of the stage box.
   */
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState<StageFit | null>(null);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !interactive || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const scale = Math.min(width / REGION_VIEW.w, height / REGION_VIEW.h);
      setFit({
        scale,
        offsetX: (width - REGION_VIEW.w * scale) / 2,
        offsetY: (height - REGION_VIEW.h * scale) / 2,
        width,
        height,
      });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [interactive]);

  /**
   * The card sits above its pin like a map tooltip, clamped inside the stage,
   * and drops below when a northern district would push it off the top. The
   * caret keeps pointing at the pin even after clamping.
   */
  const card =
    activeHub && activeCard && fit
      ? (() => {
          const x = fit.offsetX + (activeHub.x - REGION_VIEW.x) * fit.scale;
          const y = fit.offsetY + (activeHub.y - REGION_VIEW.y) * fit.scale;
          const half = CARD_W / 2 + 8;
          const left = Math.min(Math.max(x, half), Math.max(half, fit.width - half));
          const below = y < 132;
          return {
            below,
            caretOffset: x - left,
            style: {
              left,
              top: y + (below ? CARD_GAP : -CARD_GAP),
              transform: below ? "translate(-50%, 0)" : "translate(-50%, -100%)",
            } as CSSProperties,
          };
        })()
      : null;

  /** Emphasised pins: network centres + any district with live data */
  const visibleHubs = useMemo(
    () =>
      MAP_HUBS.filter(
        (c) => NETWORK_SET.has(c.id) || liveHubIds.has(c.id) || cardByHub.has(c.id),
      ),
    [liveHubIds, cardByHub],
  );
  const emphasised = useMemo(() => new Set(visibleHubs.map((h) => h.id)), [visibleHubs]);

  return (
    <div className={cn("relative", className)}>
      <div
        ref={stageRef}
        className={cn("ub-auth-map-stage absolute inset-0", float && "ub-auth-map-float")}
      >
        {/* Masked artwork layer — the hub card sits outside it so it never fades */}
        <div className="ub-auth-map-art absolute inset-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/auth/ap-ts-map.svg"
            alt=""
            draggable={false}
            className={cn(
              "ub-auth-map-img pointer-events-none h-full w-full object-contain object-center select-none",
              dim && "opacity-70",
            )}
          />

          <svg
            viewBox={VIEW_BOX}
            className={cn(
              "absolute inset-0 h-full w-full",
              interactive ? "pointer-events-auto" : "pointer-events-none",
            )}
            focusable="false"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden={!interactive}
          >
            <defs>
              <filter id={`${uid}-glow`} x="-80%" y="-80%" width="260%" height="260%">
                <feGaussianBlur stdDeviation={2.4 * U} result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* District fabric — every district wired to its neighbours */}
            <g className="pointer-events-none">
              {DISTRICT_LINKS.map(([aId, bId]) => {
                const a = hubById.get(aId);
                const b = hubById.get(bId);
                if (!a || !b) return null;
                const lit = activeId === aId || activeId === bId;
                return (
                  <line
                    key={`mesh-${aId}-${bId}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={BRAND}
                    strokeOpacity={dim ? 0.07 : lit ? 0.34 : 0.14}
                    strokeWidth={(lit ? 1.1 : 0.85) * U}
                    strokeLinecap="round"
                  />
                );
              })}
            </g>

            {/* Every district gets a pin; the quiet ones stay as small dots */}
            <g className="pointer-events-none">
              {MAP_HUBS.filter((c) => !emphasised.has(c.id)).map((c) => (
                <circle
                  key={`dot-${c.id}`}
                  cx={c.x}
                  cy={c.y}
                  r={2.6 * U}
                  fill={BRAND}
                  fillOpacity={dim ? 0.28 : 0.42}
                />
              ))}
            </g>

            {/* Animated trade corridors */}
            {NETWORK_PATHS.map(([aId, bId], k) => {
              const a = hubById.get(aId);
              const b = hubById.get(bId);
              if (!a || !b) return null;
              const lit = activeId === aId || activeId === bId;
              return (
                <line
                  key={`${aId}-${bId}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={BRAND}
                  strokeOpacity={dim ? 0.12 : lit ? 0.55 : 0.28}
                  strokeWidth={(lit ? 1.75 : 1.25) * U}
                  strokeDasharray={`${5 * U} ${7 * U}`}
                  strokeLinecap="round"
                  className="ub-auth-dash pointer-events-none"
                  style={
                    {
                      animationDelay: `${-(k * 0.55)}s`,
                      "--ub-dash-shift": `${(-24 * U).toFixed(2)}`,
                    } as CSSProperties
                  }
                />
              );
            })}

            {visibleHubs.map((c, k) => {
              const hasCard = cardByHub.has(c.id);
              const isNetwork = NETWORK_SET.has(c.id);
              const isActive = c.id === activeId;
              const rRing = (isActive ? 16 : isNetwork ? 13 : 10) * U;
              const rCore = (isActive ? 6.5 : isNetwork ? 5.5 : 4) * U;
              const flip = c.labelSide ? c.labelSide === "left" : c.x > LABEL_FLIP_X;

              return (
                <g
                  key={c.id}
                  className={cn(hasCard && interactive && "cursor-pointer")}
                  onMouseEnter={() => {
                    if (hasCard && interactive) onActiveChange?.(c.id);
                  }}
                  onMouseLeave={() => {
                    if (hasCard && interactive) onActiveChange?.(null);
                  }}
                  onFocus={() => {
                    if (hasCard && interactive) onActiveChange?.(c.id);
                  }}
                  onBlur={() => {
                    if (hasCard && interactive) onActiveChange?.(null);
                  }}
                  tabIndex={hasCard && interactive ? 0 : undefined}
                  // aria-label on a <g> is only reliably exposed once it has an
                  // ARIA role — decorative dots get aria-hidden instead of a
                  // label nothing can announce correctly.
                  role={hasCard && interactive ? "button" : undefined}
                  aria-hidden={hasCard && interactive ? undefined : true}
                  aria-label={
                    hasCard && interactive
                      ? `${c.name}: ${cardByHub.get(c.id)!.title}`
                      : undefined
                  }
                >
                  {hasCard && interactive && (
                    <circle cx={c.x} cy={c.y} r={22 * U} fill="transparent" />
                  )}
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={rRing}
                    fill="none"
                    stroke={BRAND}
                    strokeOpacity={isActive ? 0.5 : isNetwork ? 0.32 : 0.18}
                    className="animate-ping pointer-events-none"
                    style={{
                      animationDuration: isNetwork ? "3.2s" : "4s",
                      animationDelay: `${-(k * 0.35)}s`,
                      transformOrigin: `${c.x}px ${c.y}px`,
                    }}
                  />
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={rCore}
                    fill={BRAND}
                    fillOpacity={dim ? 0.45 : isNetwork || hasCard ? 0.92 : 0.5}
                    className="pointer-events-none"
                    filter={isActive || isNetwork ? `url(#${uid}-glow)` : undefined}
                  />
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={(isActive ? 2.4 : 1.9) * U}
                    fill="var(--color-card, #fff)"
                    fillOpacity="0.95"
                    className="pointer-events-none"
                  />
                  {showLabels && (isNetwork || hasCard || c.label) && (
                    <text
                      x={c.x + (flip ? -11 : 11) * U}
                      y={c.y + 4 * U}
                      textAnchor={flip ? "end" : "start"}
                      fontSize={15 * U}
                      fontWeight="600"
                      fill="currentColor"
                      className="text-ink pointer-events-none select-none"
                      opacity={isActive ? 0.88 : isNetwork ? (dim ? 0.35 : 0.55) : 0.32}
                    >
                      {c.name}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>

        {interactive && activeCard && activeHub && card && (
          <div
            className="animate-fade pointer-events-none absolute z-30 w-[13.5rem]"
            style={card.style}
          >
            <HubCardBubble
              card={activeCard}
              city={activeHub.name}
              caretOffset={card.caretOffset}
              caretOnTop={card.below}
            />
          </div>
        )}
      </div>
    </div>
  );
}

function HubCardBubble({
  card,
  city,
  caretOffset = 0,
  caretOnTop = false,
}: {
  card: AuthHubCard;
  city: string;
  /** Pixels from the card's centre to the pin it belongs to. */
  caretOffset?: number;
  caretOnTop?: boolean;
}) {
  const ui = KIND_UI[card.kind];
  const Icon = ui.icon;
  return (
    <div className="ub-auth-glass-card relative rounded-[14px] px-3 py-2.5">
      <span
        aria-hidden
        className={cn("ub-auth-card-caret", caretOnTop && "ub-auth-card-caret--top")}
        style={{ left: `calc(50% + ${Math.round(caretOffset)}px)` }}
      />
      <p className="text-[9px] font-bold tracking-[0.08em] text-brand uppercase">{city}</p>
      <p className="mt-1 flex items-center gap-1.5 text-[12px] font-bold tracking-tight text-ink">
        <Icon className={cn("size-3.5 shrink-0", ui.iconClass)} />
        <span className="truncate">{card.title}</span>
      </p>
      <p className="mt-0.5 line-clamp-2 text-[10.5px] leading-snug text-ink-2/90">{card.sub}</p>
    </div>
  );
}

/* Desktop left panel */
export function ExperiencePanel() {
  const showcase = useAuthShowcase();
  const { communities: communitiesOn } = useSurfaces();
  const stats = useMemo(() => {
    const all = showcase?.stats ?? [
      { key: "businesses" as const, label: "Businesses", value: 0 },
      { key: "members" as const, label: "Members", value: 0 },
      { key: "cities" as const, label: "Cities", value: 0 },
      { key: "communities" as const, label: "Communities", value: 0 },
    ];
    /* Communities is held back (surface.communities, opt-in) — no stat for it. */
    return communitiesOn ? all : all.filter((st) => st.key !== "communities");
  }, [showcase?.stats, communitiesOn]);
  const hubs = useMemo(
    () => (showcase?.hubs ?? []).filter((h) => communitiesOn || h.kind !== "community"),
    [showcase?.hubs, communitiesOn],
  );
  const loaded = !!showcase?.loaded;
  const hero = useMemo(() => buildAuthHeroLines(stats), [stats]);

  const [i, setI] = useState(0);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [userHovering, setUserHovering] = useState(false);

  const cycleHubs = useMemo(
    () => hubs.filter((h, idx, arr) => arr.findIndex((x) => x.hubId === h.hubId) === idx),
    [hubs],
  );

  useEffect(() => {
    const id = window.setInterval(() => setI((x) => (x + 1) % hero.length), 4200);
    return () => window.clearInterval(id);
  }, [hero.length]);

  useEffect(() => {
    if (userHovering || cycleHubs.length === 0) return;
    let idx = 0;
    setActiveId(cycleHubs[0]?.hubId ?? null);
    const id = window.setInterval(() => {
      idx = (idx + 1) % cycleHubs.length;
      setActiveId(cycleHubs[idx]?.hubId ?? null);
    }, 3600);
    return () => window.clearInterval(id);
  }, [userHovering, cycleHubs]);

  function handleActiveChange(id: string | null) {
    if (id) {
      setUserHovering(true);
      setActiveId(id);
    } else {
      setUserHovering(false);
    }
  }

  return (
    <aside className="ub-auth-experience relative hidden min-h-dvh basis-[58%] overflow-hidden xl:basis-[60%] lg:flex lg:flex-col">
      {/*
        Map frame: both states in full (no crop), sitting high in the panel so
        the copy block below only ever overlaps the fade, not the pins.
      */}
      <div className="ub-auth-map-frame absolute z-[1]">
        <RegionNetwork
          className="h-full w-full"
          showLabels
          interactive
          float
          activeId={activeId}
          onActiveChange={handleActiveChange}
          hubCards={hubs}
          activeCityNames={showcase?.activeCities ?? []}
        />
      </div>

      {/* No white washes over the panel — .ub-auth-map-art masks the artwork
          itself, so nothing paints an edge where the panel ends. */}

      <div className="relative z-10 flex flex-1 flex-col p-8 xl:p-12 2xl:p-14">
        <div className="flex items-center gap-3">
          <Wordmark />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-card/70 px-2.5 py-1 text-[10px] font-bold tracking-wide text-ink-2 shadow-soft backdrop-blur-md">
            <span className="size-1.5 animate-pulse rounded-full bg-success" aria-hidden />
            Telangana · Andhra Pradesh
          </span>
        </div>
        <div className="ub-auth-copy relative mt-auto mb-12 max-w-[min(100%,20rem)] xl:mb-16 xl:max-w-md">
          <div key={i} className="animate-fade">
            <h2 className="text-3xl leading-[1.12] font-extrabold tracking-[-0.035em] text-balance xl:text-[2.35rem] 2xl:text-4xl">
              {hero[i]?.title}
            </h2>
            <p className="mt-3 max-w-[36ch] text-[14px] leading-relaxed text-pretty text-ink-2 xl:mt-3.5 xl:text-[15px]">
              {hero[i]?.sub}
            </p>
          </div>
          <div className="mt-5 flex gap-1.5" aria-hidden>
            {hero.map((_, d) => (
              <span
                key={d}
                className={cn(
                  "h-1 rounded-full transition-all duration-300",
                  d === i ? "w-6 bg-brand" : "w-1.5 bg-ink-3/30",
                )}
              />
            ))}
          </div>
          <StatsRow stats={stats} loaded={loaded} />
          {loaded && hubs.length === 0 && (
            <p className="mt-3 flex items-center gap-1.5 text-[11px] text-ink-3">
              <Building2 className="size-3.5" />
              Live map updates as businesses publish on Uniklife.
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}

/**
 * Phone / PWA only — Framer-style top chrome.
 * Compact brand row + one rotating value prop + micro metrics.
 * Kept short so the form remains above the fold on ~700px viewports.
 * (Desktop uses ExperiencePanel.)
 */
export function MobileAuthHero() {
  const showcase = useAuthShowcase();
  const { communities: communitiesOn } = useSurfaces();
  const stats = useMemo(() => {
    const all = showcase?.stats ?? [
      { key: "businesses" as const, label: "Businesses", value: 0 },
      { key: "members" as const, label: "Members", value: 0 },
      { key: "cities" as const, label: "Cities", value: 0 },
      { key: "communities" as const, label: "Communities", value: 0 },
    ];
    /* Communities is held back (surface.communities, opt-in) — no stat for it. */
    return communitiesOn ? all : all.filter((st) => st.key !== "communities");
  }, [showcase?.stats, communitiesOn]);
  const loaded = !!showcase?.loaded;
  const hero = useMemo(() => buildAuthHeroLines(stats), [stats]);
  const [i, setI] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setI((x) => (x + 1) % hero.length), 4800);
    return () => window.clearInterval(id);
  }, [hero.length]);

  return (
    <div className="ub-auth-mobile-hero relative mb-3 w-full shrink-0 lg:hidden">
      {/* App bar */}
      <div className="flex items-center justify-between gap-3">
        <Wordmark />
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-card/80 px-2.5 py-1 text-[10px] font-bold tracking-wide text-ink-2 shadow-soft backdrop-blur-md">
          <span className="size-1.5 animate-pulse rounded-full bg-success" aria-hidden />
          Live · Telangana & AP
        </span>
      </div>

      {/* Value prop — single line title on short screens, 2-line sub max */}
      <div key={i} className="animate-fade mt-2.5 sm:mt-3">
        <p className="text-[10.5px] font-bold tracking-[0.09em] text-brand uppercase">
          India&apos;s business OS
        </p>
        <h2 className="mt-0.5 text-[1.15rem] leading-[1.18] font-extrabold tracking-[-0.03em] text-ink sm:mt-1 sm:text-[1.3rem]">
          {hero[i]?.title}
        </h2>
        <p className="mt-1 line-clamp-2 max-w-[36ch] text-[12px] leading-relaxed text-ink-2 sm:text-[13px]">
          {hero[i]?.sub}
        </p>
      </div>

      {/* Progress dots */}
      <div className="mt-2 flex gap-1.5" aria-hidden>
        {hero.map((_, d) => (
          <span
            key={d}
            className={cn(
              "h-1 rounded-full transition-all duration-300",
              d === i ? "w-5 bg-brand" : "w-1.5 bg-ink-3/25",
            )}
          />
        ))}
      </div>

      {/* Micro metrics — horizontal chips; hide on very short viewports via CSS */}
      <div className="ub-auth-mobile-stats scroll-rail mt-2.5 flex gap-2 sm:mt-3">
        {stats.map((s) => (
          <div
            key={s.key}
            className={cn(
              "flex min-w-[4.25rem] shrink-0 flex-col rounded-[14px] border border-line/70",
              "bg-card/75 px-2.5 py-1.5 shadow-soft backdrop-blur-md sm:min-w-[4.5rem] sm:px-3 sm:py-2",
            )}
          >
            <span
              className={cn(
                "text-[12.5px] font-extrabold tracking-tight tabular-nums text-ink sm:text-[13px]",
                !loaded && "animate-pulse text-ink-3",
              )}
            >
              {loaded ? formatCount(s.value) : "—"}
            </span>
            <span className="mt-0.5 text-[9px] font-semibold tracking-wide text-ink-3 uppercase sm:text-[9.5px]">
              {s.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function MobileMapWatermark() {
  const showcase = useAuthShowcase();
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden opacity-[0.55] lg:hidden"
    >
      <RegionNetwork
        className="absolute top-[18%] left-1/2 h-[min(70vh,520px)] w-[min(120vw,480px)] -translate-x-1/2"
        showLabels={false}
        dim
        hubCards={showcase?.hubs ?? []}
        activeCityNames={showcase?.activeCities ?? []}
      />
      <div className="absolute inset-0 bg-gradient-to-b from-bg/50 via-bg/80 to-bg" />
    </div>
  );
}
