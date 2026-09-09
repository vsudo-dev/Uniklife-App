"use client";

import { Crown, Medal, Sparkles, Trophy } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { CountUp } from "@/components/ui/count-up";
import { cn } from "@/lib/utils";
import { fanLevel, type RankedLeader } from "@/lib/leaderboard";

const PLACE = [
  {
    // 1st
    rank: 1 as const,
    grad: "from-amber-300 via-yellow-400 to-orange-500",
    glow: "shadow-[0_12px_40px_-12px_rgba(245,158,11,0.55)]",
    bar: "from-amber-400/90 via-yellow-400/80 to-amber-500/40",
    medal: "bg-gradient-to-br from-amber-300 to-amber-600 text-white",
    label: "text-gold",
    height: "h-[9.5rem] sm:h-[11rem]",
    delay: "0.12s",
  },
  {
    // 2nd
    rank: 2 as const,
    grad: "from-slate-200 via-slate-300 to-slate-500",
    glow: "shadow-[0_10px_32px_-12px_rgba(100,116,139,0.45)]",
    bar: "from-slate-300/90 via-slate-400/70 to-slate-500/30",
    medal: "bg-gradient-to-br from-slate-300 to-slate-500 text-white",
    label: "text-ink-2",
    height: "h-[7.5rem] sm:h-[9rem]",
    delay: "0.04s",
  },
  {
    // 3rd
    rank: 3 as const,
    grad: "from-orange-300 via-amber-500 to-orange-700",
    glow: "shadow-[0_10px_32px_-12px_rgba(249,115,22,0.4)]",
    bar: "from-orange-400/85 via-amber-500/65 to-orange-600/30",
    medal: "bg-gradient-to-br from-orange-400 to-orange-700 text-white",
    label: "text-market",
    height: "h-[6.5rem] sm:h-[8rem]",
    delay: "0.2s",
  },
] as const;

/**
 * Top-3 podium — Framer artboard energy.
 * Order: 2nd · 1st · 3rd with bar height hierarchy + medal float.
 */
export function Podium({
  top,
  onOpen,
}: {
  top: RankedLeader[];
  onOpen: (l: RankedLeader) => void;
}) {
  if (top.length < 3) return null;
  const order = [top[1], top[0], top[2]];

  return (
    <section
      className="relative overflow-hidden rounded-[24px] border border-line bg-card p-3 sm:p-5"
      aria-label="Top three"
    >
      {/* Atmosphere */}
      <div
        className="pointer-events-none absolute inset-0 opacity-80"
        aria-hidden
        style={{
          background:
            "radial-gradient(ellipse 50% 60% at 50% 100%, color-mix(in srgb, #f59e0b 16%, transparent), transparent 70%)",
        }}
      />
      <div
        className="pointer-events-none absolute -top-8 left-1/2 size-40 -translate-x-1/2 rounded-full bg-gold/15 blur-3xl"
        aria-hidden
      />

      <div className="relative mb-4 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-[12px] bg-gold/15 text-gold">
            <Trophy className="size-4" strokeWidth={2.1} />
          </span>
          <div>
            <p className="text-[13px] font-bold tracking-tight text-ink">Podium</p>
            <p className="text-[11px] text-ink-3">Live reputation leaders</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-card-2/70 px-2.5 py-1 text-[10px] font-semibold text-ink-3">
          <Sparkles className="size-3 text-gold" />
          Top 3
        </span>
      </div>

      <div className="relative grid grid-cols-3 items-end gap-2 sm:gap-4">
        {order.map((l) => {
          const cfg = PLACE[l.rank - 1] ?? PLACE[2];
          const level = fanLevel(l.fans);
          const isFirst = l.rank === 1;

          return (
            <button
              key={l.id}
              type="button"
              onClick={() => onOpen(l)}
              className={cn(
                "group relative flex w-full flex-col items-center text-center",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/40 focus-visible:ring-offset-2 focus-visible:ring-offset-card",
              )}
              style={{ animationDelay: cfg.delay }}
            >
              {/* Crown / medal icon */}
              <div className="mb-1 flex h-6 items-center justify-center">
                {isFirst ? (
                  <Crown
                    className="ub-lb-medal size-5 text-gold sm:size-6"
                    fill="currentColor"
                    strokeWidth={1.5}
                  />
                ) : (
                  <Medal
                    className={cn("size-4 sm:size-5", cfg.label)}
                    strokeWidth={1.9}
                  />
                )}
              </div>

              {/* Avatar + rank badge */}
              <div
                className={cn(
                  "relative shrink-0 transition duration-200 group-hover:-translate-y-1 group-hover:scale-[1.03]",
                  isFirst && "ub-lb-float",
                )}
              >
                <span
                  className={cn(
                    "block rounded-[28%] bg-gradient-to-br p-[2.5px]",
                    cfg.grad,
                    isFirst && "ub-lb-glow-ring",
                  )}
                >
                  <Avatar
                    name={l.name}
                    src={l.avatarUrl}
                    size={isFirst ? 58 : 48}
                    shape="squircle"
                    className="ring-2 ring-card"
                  />
                </span>
                <span
                  className={cn(
                    "absolute -bottom-1 left-1/2 grid size-6 -translate-x-1/2 place-items-center rounded-full text-[11px] font-extrabold ring-[3px] ring-card sm:size-7 sm:text-xs",
                    cfg.medal,
                    cfg.glow,
                  )}
                >
                  {l.rank}
                </span>
              </div>

              {/* Identity */}
              <div className="mt-3.5 w-full min-w-0 px-0.5">
                <div className="flex min-w-0 items-center justify-center gap-0.5">
                  <p className="truncate text-[12px] font-bold leading-tight tracking-tight sm:text-[13.5px]">
                    {l.name.split(" ")[0]}
                  </p>
                  {l.verified && <Verified className="size-3 shrink-0 sm:size-3.5" />}
                </div>
                <p className="mt-0.5 truncate text-[10px] leading-tight text-ink-3 sm:text-[11px]">
                  {l.company}
                </p>
              </div>

              {/* Score */}
              <div className="mt-1.5 w-full">
                <p className={cn("text-[15px] font-extrabold tabular-nums tracking-tight sm:text-lg", cfg.label)}>
                  <CountUp value={String(l.reputation)} />
                </p>
                <p className="text-[10px] font-medium text-ink-3">rep</p>
              </div>

              {/* Level pill */}
              <span
                className={cn(
                  "mt-1.5 max-w-full truncate rounded-full px-2 py-0.5 text-[9px] font-semibold sm:text-[10px]",
                  level.cls,
                )}
              >
                {level.name}
              </span>

              {/* Podium bar */}
              <div
                className={cn(
                  "ub-lb-bar relative mt-3 w-full overflow-hidden rounded-t-[14px]",
                  cfg.height,
                  "bg-gradient-to-t",
                  cfg.bar,
                  "ring-1 ring-inset ring-white/20 dark:ring-white/10",
                  "transition group-hover:brightness-105",
                )}
                style={{ animationDelay: cfg.delay }}
                aria-hidden
              >
                <div className="absolute inset-x-0 top-0 h-px bg-white/40" />
                <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.22)_0%,transparent_40%)]" />
                {isFirst && (
                  <Sparkles className="absolute top-3 left-1/2 size-4 -translate-x-1/2 text-white/70" />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
