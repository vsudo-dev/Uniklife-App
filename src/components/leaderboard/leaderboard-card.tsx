"use client";

import {
  Check,
  ChevronRight,
  Flame,
  Minus,
  Plus,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { CountUp } from "@/components/ui/count-up";
import { cn } from "@/lib/utils";
import { ACHIEVEMENTS, fanLevel, type RankedLeader } from "@/lib/leaderboard";

/**
 * Rank row — artboard density with icon-led stats.
 * Grid: [rank] [avatar] [identity] [stats…] [follow]
 */
export function LeaderboardCard({
  leader,
  reputation,
  followed,
  onFollow,
  onOpen,
  index = 0,
}: {
  leader: RankedLeader;
  reputation: number;
  followed: boolean;
  onFollow: () => void;
  onOpen: () => void;
  index?: number;
}) {
  const level = fanLevel(leader.fans);
  const topAchievement = leader.achievements[0] ? ACHIEVEMENTS[leader.achievements[0]] : null;
  const topTen = leader.rank <= 10;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      style={{ animationDelay: `${Math.min(index, 12) * 0.04}s` }}
      className={cn(
        "ub-lb-rise group grid w-full cursor-pointer items-center gap-x-3 rounded-[16px] border border-line bg-card px-3 py-3",
        "shadow-soft transition duration-150",
        "hover:-translate-y-0.5 hover:border-brand/25 hover:shadow-lift",
        "focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:outline-none",
        "grid-cols-[2.5rem_2.75rem_minmax(0,1fr)_auto]",
        "sm:grid-cols-[2.75rem_3rem_minmax(0,1fr)_5.5rem_auto]",
        "md:grid-cols-[2.75rem_3rem_minmax(0,1fr)_5.5rem_4.75rem_auto]",
        topTen && "bg-gradient-to-r from-card via-card to-gold/[0.04]",
      )}
    >
      {/* Rank */}
      <div className="flex flex-col items-center justify-center">
        <span
          className={cn(
            "flex size-8 items-center justify-center rounded-[10px] text-[13px] font-extrabold tabular-nums",
            topTen
              ? "bg-gold/12 text-gold ring-1 ring-gold/20"
              : "bg-card-2 text-ink",
          )}
        >
          {leader.rank}
        </span>
        <Movement move={leader.move} />
      </div>

      {/* Avatar */}
      <div className={cn("justify-self-center rounded-[26%] bg-gradient-to-br p-[2px]", level.ring)}>
        <Avatar
          name={leader.name}
          src={leader.avatarUrl}
          size={40}
          shape="squircle"
          className="ring-2 ring-card"
        />
      </div>

      {/* Identity */}
      <div className="min-w-0 overflow-hidden">
        <div className="flex min-w-0 items-center gap-1">
          <p className="truncate text-[13px] font-bold leading-tight tracking-tight sm:text-sm">
            {leader.name}
          </p>
          {leader.verified && <Verified className="size-3.5 shrink-0" />}
        </div>
        <p className="mt-0.5 truncate text-[11px] leading-tight text-ink-3 sm:text-xs">
          {leader.company}
          <span className="text-ink-3/50"> · </span>
          {leader.city}
        </p>
        <div className="mt-1.5 flex min-w-0 items-center gap-1.5 overflow-hidden">
          <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold", level.cls)}>
            <Flame className="size-2.5 shrink-0 opacity-80" />
            {level.name}
          </span>
          {topAchievement && (
            <span
              className={cn(
                "hidden min-w-0 max-w-[10rem] items-center gap-1 truncate rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-flex",
                topAchievement.cls,
              )}
            >
              <topAchievement.icon className="size-3 shrink-0" />
              <span className="truncate">{topAchievement.label}</span>
            </span>
          )}
        </div>
      </div>

      {/* Fans */}
      <div className="hidden min-w-0 flex-col items-end justify-center sm:flex">
        <p className="inline-flex items-center gap-1 text-[13px] font-extrabold leading-none tabular-nums">
          <CountUp value={String(leader.fans)} />
        </p>
        {leader.fanTrend > 0 ? (
          <p className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold text-success">
            <TrendingUp className="size-3 shrink-0" />
            +{leader.fanTrend.toLocaleString("en-IN")}
          </p>
        ) : (
          <p className="mt-0.5 text-[10px] text-ink-3">fans</p>
        )}
      </div>

      {/* Reputation */}
      <div className="hidden min-w-0 flex-col items-end justify-center md:flex">
        <p className="inline-flex items-center gap-1 text-[13px] font-extrabold leading-none tabular-nums text-analytics">
          <Sparkles className="size-3 text-analytics/80" />
          {reputation}
        </p>
        <p className="mt-0.5 text-[10px] text-ink-3">rep</p>
      </div>

      {/* Follow */}
      <div className="flex items-center gap-1 justify-self-end">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onFollow();
          }}
          aria-pressed={followed}
          aria-label={followed ? "Following" : "Follow"}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] font-semibold transition active:scale-95 sm:px-3",
            followed
              ? "bg-card-2 text-ink-2 ring-1 ring-line hover:bg-line"
              : "bg-brand text-white shadow-soft hover:brightness-110",
          )}
        >
          {followed ? <Check className="size-3.5" strokeWidth={2.4} /> : <Plus className="size-3.5" strokeWidth={2.4} />}
          <span className="hidden sm:inline">{followed ? "Following" : "Follow"}</span>
        </button>
        <ChevronRight
          className="hidden size-4 shrink-0 text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-ink lg:block"
          aria-hidden
        />
      </div>
    </div>
  );
}

function Movement({ move }: { move: number }) {
  if (move > 0)
    return (
      <span className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-bold text-success">
        <TrendingUp className="size-2.5" />
        {move}
      </span>
    );
  if (move < 0)
    return (
      <span className="mt-1 inline-flex items-center gap-0.5 text-[10px] font-bold text-danger">
        <TrendingDown className="size-2.5" />
        {Math.abs(move)}
      </span>
    );
  return <Minus className="mt-1 size-2.5 text-ink-3" aria-label="No change" />;
}
