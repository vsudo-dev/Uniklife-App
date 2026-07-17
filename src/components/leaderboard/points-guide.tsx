"use client";

import { ArrowUpRight, Info, Sparkles, Trophy, Zap } from "lucide-react";
import { POINT_GUIDE } from "@/lib/leaderboard";
import { cn } from "@/lib/utils";

/**
 * How points are earned — icon-forward card grid with Framer density.
 */
export function PointsGuide() {
  return (
    <section className="space-y-5" aria-labelledby="points-guide-title">
      <header className="flex items-start gap-3">
        <span className="relative flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-gold/20 to-market/15 text-gold ring-1 ring-gold/20">
          <Trophy className="size-5" strokeWidth={2} />
          <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-brand text-white shadow-soft">
            <Zap className="size-2.5" fill="currentColor" />
          </span>
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="points-guide-title" className="text-[16px] font-bold tracking-tight text-ink">
            How you earn points
          </h2>
          <p className="mt-1 text-[13px] leading-relaxed text-ink-3">
            Rankings reward real business activity — posts, community, marketplace, directory,
            learning and events all feed reputation.
          </p>
        </div>
      </header>

      <div className="ub-lb-stagger grid grid-cols-1 gap-3 sm:grid-cols-2">
        {POINT_GUIDE.map((cat) => {
          const Icon = cat.icon;
          return (
            <article
              key={cat.id}
              className={cn(
                "group flex min-w-0 flex-col overflow-hidden rounded-[18px] border border-line bg-card",
                "shadow-soft transition duration-150 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-lift",
              )}
            >
              <div className="relative flex items-start gap-3 border-b border-line/80 px-3.5 py-3.5">
                <span
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-[12px] ring-1 ring-black/[0.03]",
                    cat.tint,
                    cat.accent,
                  )}
                >
                  <Icon className="size-[18px]" strokeWidth={2} />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-[13.5px] font-bold tracking-tight text-ink">
                    {cat.title}
                  </h3>
                  <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-ink-3">
                    {cat.description}
                  </p>
                </div>
                <ArrowUpRight className="size-4 shrink-0 text-ink-3 opacity-0 transition group-hover:opacity-100" />
              </div>

              <ul className="flex flex-col">
                {cat.actions.map((a, i) => (
                  <li
                    key={a.label}
                    className={cn(
                      "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-3.5 py-2.5",
                      i > 0 && "border-t border-line/60",
                    )}
                  >
                    <div className="min-w-0">
                      <p className="text-[12.5px] font-medium leading-snug text-ink">{a.label}</p>
                      {a.hint ? (
                        <p className="mt-0.5 text-[10.5px] leading-snug text-ink-3">{a.hint}</p>
                      ) : null}
                    </div>
                    <span
                      className={cn(
                        "mt-0.5 shrink-0 rounded-[8px] px-1.5 py-1 text-[11px] font-extrabold tabular-nums leading-none",
                        cat.tint,
                        cat.accent,
                      )}
                    >
                      {a.points}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </div>

      <div className="flex items-start gap-2.5 rounded-[16px] border border-line bg-gradient-to-r from-card-2/60 to-brand/[0.04] px-3.5 py-3.5">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-card text-ink-2 ring-1 ring-line">
          <Info className="size-3.5" strokeWidth={2} />
        </span>
        <p className="text-[12.5px] leading-relaxed text-ink-3">
          <span className="font-semibold text-ink-2">Fair ranking. </span>
          Business growth and marketplace outcomes outweigh social vanity. Abuse, spam and fake
          reviews are removed and can cost reputation.
        </p>
        <Sparkles className="mt-0.5 size-4 shrink-0 text-gold/70" />
      </div>
    </section>
  );
}
