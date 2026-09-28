"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useUrlChoice } from "@/lib/url-state";
import {
  Award,
  Building2,
  ChevronRight,
  Flame,
  GraduationCap,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  Store,
  Target,
  Trophy,
  Users,
  Zap,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { CountUp } from "@/components/ui/count-up";
import { EmptyState } from "@/components/ui/empty-state";
import { Modal } from "@/components/ui/modal";
import { cn } from "@/lib/utils";
import { useSurfaces } from "@/lib/surfaces";
import {
  fanLevel,
  fetchLeaderboardFromSupabase,
  nextMilestone,
  rankLeaders,
  subscribeToLeaderboard,
  type Leader,
  type RankedLeader,
} from "@/lib/leaderboard";
import { useStore } from "@/lib/store";
import { LeaderboardCard } from "./leaderboard-card";
import { Podium } from "./podium";
import { PointsGuide } from "./points-guide";
import { ReputationDetail } from "./reputation-panel";

type BoardFilter = "all" | "verified" | "community" | "learning";

type Selected = {
  leader: Leader;
  rank: number;
  cityRank?: number;
  industryRank?: number;
};

const FILTERS: {
  id: BoardFilter;
  label: string;
  icon: typeof Trophy;
  cls: string;
  active: string;
}[] = [
  {
    id: "all",
    label: "All",
    icon: Trophy,
    cls: "text-ink-3",
    active: "bg-ink text-bg",
  },
  {
    id: "verified",
    label: "Verified",
    icon: Award,
    cls: "text-brand",
    active: "bg-brand text-white",
  },
  {
    id: "community",
    label: "Community",
    icon: Users,
    cls: "text-community",
    active: "bg-community text-white",
  },
  {
    id: "learning",
    label: "Learning",
    icon: GraduationCap,
    cls: "text-learn",
    active: "bg-learn text-white",
  },
];

/**
 * Live leaderboard — Framer/Figma product craft.
 * Hero atmosphere · podium · you card · rank list · points guide.
 */
export function LeaderboardScreen() {
  const [query, setQuery] = useState("");
  const [rawFilter, setFilter] = useState<BoardFilter>("all");
  /* The Community board belongs to the held-back Communities section. */
  const { communities: communitiesOn } = useSurfaces();
  const filter: BoardFilter = rawFilter === "community" && !communitiesOn ? "all" : rawFilter;
  const shownFilters = FILTERS.filter((f) => f.id !== "community" || communitiesOn);
  /* The learning board and the verified board are different answers to "who is
     doing well", and both are things people send to each other. */
  const writeFilterUrl = useUrlChoice(
    "filter",
    FILTERS.map((item) => item.id),
    "all",
    (id) => setFilter(id as BoardFilter),
  );

  function selectFilter(id: BoardFilter) {
    setFilter(id);
    writeFilterUrl(id);
  }
  const [followed, setFollowed] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Selected | null>(null);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [live, setLive] = useState(false);
  /* True once the first fetch has settled — until then the summary cards show
     skeletons, so "loading" is never confused with a real 0. */
  const [hasLoaded, setHasLoaded] = useState(false);

  const authUser = useStore((s) => s.authUser);
  const profile = useStore((s) => s.userProfile);

  const load = useCallback(async (opts?: { quiet?: boolean }) => {
    if (!opts?.quiet) setLoading(true);
    setError(null);
    try {
      const result = await fetchLeaderboardFromSupabase();
      setLeaders(result.leaders);
      if (result.error) setError(result.error);
    } catch {
      setError("Could not load live leaderboard.");
      setLeaders([]);
    } finally {
      if (!opts?.quiet) setLoading(false);
      setHasLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
    // Realtime: any ranking input change refetches cloud data (no local mock)
    const stop = subscribeToLeaderboard(() => {
      setLive(true);
      void load({ quiet: true });
    });
    return () => stop();
  }, [load]);

  const filteredLeaders = useMemo(() => {
    if (filter === "all") return leaders;
    return leaders.filter((l) => {
      if (filter === "verified") return l.verified;
      if (filter === "community") return l.breakdown.community > 0 || l.scopes.includes("community");
      if (filter === "learning") return l.breakdown.learning > 0 || l.scopes.includes("learning");
      return true;
    });
  }, [leaders, filter]);

  const ranked = useMemo(() => rankLeaders(filteredLeaders, query), [filteredLeaders, query]);
  const showPodium = !query && filter === "all" && ranked.length >= 3;
  const list = showPodium ? ranked.slice(3) : ranked;

  const you: RankedLeader | null = useMemo(() => {
    if (!authUser?.id && !profile.name) return null;
    const fullRanked = rankLeaders(leaders, "");
    const byId = fullRanked.find((l) => l.id === authUser?.id);
    if (byId) return byId;
    const byName = fullRanked.find(
      (l) =>
        l.name.toLowerCase() === (profile.name || authUser?.name || "").toLowerCase(),
    );
    return byName ?? null;
  }, [leaders, authUser, profile.name]);

  const toggleFollow = (id: string) =>
    setFollowed((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const stats = useMemo(() => {
    const total = leaders.length;
    const verified = leaders.filter((l) => l.verified).length;
    const topRep = ranked[0]?.reputation ?? 0;
    return { total, verified, topRep };
  }, [leaders, ranked]);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 sm:space-y-6">
      {/* ── Hero ─────────────────────────────────────────────────────── */}
      <header className="ub-lb-hero ub-lb-rise relative p-4 sm:p-6">
        <span
          className="ub-lb-orb -left-6 -top-8 size-36 bg-gold/30"
          aria-hidden
          style={{ animationDelay: "0s" }}
        />
        <span
          className="ub-lb-orb right-0 top-4 size-28 bg-brand/25"
          aria-hidden
          style={{ animationDelay: "1.5s" }}
        />
        <span
          className="ub-lb-orb bottom-0 left-1/3 size-24 bg-ai/20"
          aria-hidden
          style={{ animationDelay: "3s" }}
        />

        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-card/80 px-2.5 py-1 text-[11px] font-semibold text-ink-2 shadow-soft backdrop-blur-sm">
                <span className="ub-lb-live size-1.5 rounded-full bg-success" />
                Realtime cloud data
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-line/80 bg-card/70 px-2.5 py-1 text-[11px] font-medium text-ink-3 backdrop-blur-sm">
                <Zap className="size-3 text-gold" />
                {live ? "Syncing live" : "Live profiles + activity"}
              </span>
            </div>

            <h1 className="flex items-center gap-3 text-[1.5rem] font-extrabold tracking-[-0.04em] text-ink sm:text-[1.75rem]">
              <span className="relative flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-gold/80 to-market text-white sm:size-12">
                <Trophy className="size-5 sm:size-6" strokeWidth={2.1} />
                <span className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white ring-2 ring-card">
                  #
                </span>
              </span>
              <span className="min-w-0">
                Leaderboard
                <span className="mt-0.5 block text-[13px] font-medium tracking-normal text-ink-3 sm:text-[14px]">
                  Reputation from real business activity — not vanity metrics.
                </span>
              </span>
            </h1>
          </div>

          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className={cn(
              btn("soft", "sm"),
              "relative z-[1] shrink-0 gap-1.5 rounded-[12px]",
            )}
          >
            {loading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            Refresh
          </button>
        </div>

        {/* Stat chips */}
        <div className="relative mt-5 grid grid-cols-3 gap-2 sm:gap-3">
          <StatChip
            icon={Users}
            label="Ranked"
            value={hasLoaded && !(loading && !leaders.length) ? String(stats.total) : null}
            tone="text-brand"
            tint="bg-brand/10"
          />
          <StatChip
            icon={Award}
            label="Verified"
            value={hasLoaded && !(loading && !leaders.length) ? String(stats.verified) : null}
            tone="text-community"
            tint="bg-community/10"
          />
          <StatChip
            icon={Sparkles}
            label="Top rep"
            value={hasLoaded && !(loading && !leaders.length) ? String(stats.topRep) : null}
            tone="text-gold"
            tint="bg-gold/12"
          />
        </div>
      </header>

      {/* ── Your standing ────────────────────────────────────────────── */}
      {you ? (
        <YouCard you={you} onOpen={() => setSelected({ leader: you, rank: you.rank })} />
      ) : (
        !loading && (
          <div className="ub-lb-rise flex items-start gap-3 rounded-[18px] border border-dashed border-line bg-card/80 p-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-card-2 text-ink-3">
              <Target className="size-[18px]" strokeWidth={1.9} />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink">Climb the board</p>
              <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-3">
                Sign in and build activity — profile, posts, products, community — to appear on the
                live leaderboard.
              </p>
            </div>
          </div>
        )
      )}

      {/* ── Search + filters ─────────────────────────────────────────── */}
      <div className="space-y-3">
        <div className="relative min-w-0">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <input
            className="input input-search w-full rounded-[14px] shadow-soft"
            placeholder="Search name, business or city…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search leaderboard"
          />
        </div>

        <div
          className="scroll-rail flex gap-1.5"
          role="tablist"
          aria-label="Leaderboard filters"
        >
          {shownFilters.map((f) => {
            const Icon = f.icon;
            const on = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => selectFilter(f.id)}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold transition-all duration-150",
                  on
                    ? cn(f.active, "shadow-soft")
                    : "bg-card text-ink-2 ring-1 ring-line hover:bg-card-2 hover:text-ink",
                )}
              >
                <Icon className={cn("size-3.5", on ? "opacity-95" : f.cls)} strokeWidth={2.1} />
                {f.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── Rankings ─────────────────────────────────────────────────── */}
      <section className="min-w-0 space-y-3" aria-label="Rankings">
        {loading && leaders.length === 0 ? (
          <LoadingBoard />
        ) : error ? (
          <EmptyState
            icon={Trophy}
            title="Leaderboard unavailable"
            description={error}
            action={
              <button type="button" className={btn("primary", "sm")} onClick={() => void load()}>
                Try again
              </button>
            }
          />
        ) : ranked.length === 0 ? (
          <EmptyState
            icon={Trophy}
            title={query || filter !== "all" ? "No matches" : "No rankings yet"}
            description={
              query || filter !== "all"
                ? "Try a different search or filter."
                : "No live members ranked yet. Real profiles with posts, products, follows and trust score appear here."
            }
          />
        ) : (
          <>
            {showPodium && (
              <Podium
                top={ranked.slice(0, 3)}
                onOpen={(l) => setSelected({ leader: l, rank: l.rank })}
              />
            )}

            {list.length > 0 && (
              <div className="space-y-2">
                {showPodium && (
                  <div className="flex items-center justify-between gap-2 px-0.5">
                    <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.08em] text-ink-3 uppercase">
                      <Flame className="size-3.5 text-market" />
                      Rankings
                    </p>
                    <p className="text-[11px] font-medium text-ink-3">
                      {list.length} more
                    </p>
                  </div>
                )}
                <div className="flex flex-col gap-2">
                  {list.map((l, i) => (
                    <LeaderboardCard
                      key={l.id}
                      leader={l}
                      reputation={l.reputation}
                      followed={followed.has(l.id)}
                      onFollow={() => toggleFollow(l.id)}
                      onOpen={() => setSelected({ leader: l, rank: l.rank })}
                      index={i}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* ── Points guide ─────────────────────────────────────────────── */}
      <div className="min-w-0 border-t border-line pt-6">
        <PointsGuide />
      </div>

      <Modal
        open={selected != null}
        onClose={() => setSelected(null)}
        title={selected?.leader.name ?? "Profile"}
        sub="Live scores from platform activity"
        size="lg"
      >
        {selected && (
          <ReputationDetail
            leader={selected.leader}
            rank={selected.rank}
            cityRank={selected.cityRank}
            industryRank={selected.industryRank}
          />
        )}
      </Modal>
    </div>
  );
}

function StatChip({
  icon: Icon,
  label,
  value,
  tone,
  tint,
}: {
  icon: typeof Users;
  label: string;
  /** null = still loading (renders a skeleton, never a fake 0). */
  value: string | null;
  tone: string;
  tint: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-[14px] border border-line/80 bg-card/80 px-3 py-2.5 shadow-soft backdrop-blur-sm">
      <div className="flex items-center gap-2">
        <span className={cn("flex size-8 items-center justify-center rounded-[10px]", tint, tone)}>
          <Icon className="size-3.5" strokeWidth={2.1} />
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-medium text-ink-3">{label}</p>
          {value === null ? (
            <span
              aria-hidden
              className="mt-1 block h-[15px] w-10 animate-pulse rounded-[5px] bg-ink/10"
            />
          ) : (
            <p className="text-[15px] font-extrabold tabular-nums tracking-tight text-ink">
              <CountUp value={value} />
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function YouCard({ you, onOpen }: { you: RankedLeader; onOpen: () => void }) {
  const level = fanLevel(you.fans);
  const ms = nextMilestone(you.fans);

  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "ub-lb-rise group relative w-full overflow-hidden rounded-[20px] border border-brand/20 bg-card p-4 text-left shadow-soft",
        "transition duration-150 hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-lift",
        "focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:outline-none",
      )}
    >
      <div className="relative flex items-start gap-3">
        <div className="flex flex-col items-center">
          <p className="text-[9px] font-bold tracking-[0.1em] text-ink-3 uppercase">You</p>
          <p className="mt-0.5 text-2xl font-extrabold leading-none tabular-nums tracking-tight text-brand sm:text-[1.75rem]">
            #{you.rank}
          </p>
        </div>

        <div className={cn("shrink-0 rounded-[26%] bg-gradient-to-br p-[2px]", level.ring)}>
          <Avatar
            name={you.name}
            src={you.avatarUrl}
            size={44}
            shape="squircle"
            className="ring-2 ring-card"
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1">
            <p className="truncate text-[14px] font-bold tracking-tight">Your standing</p>
            {you.verified && <Verified className="size-3.5 shrink-0" />}
          </div>
          <p className="mt-0.5 truncate text-[12px] text-ink-3">
            {you.company} · {you.city}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold", level.cls)}>
              <Flame className="size-2.5" />
              {level.name}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-analytics/10 px-2 py-0.5 text-[10px] font-semibold text-analytics">
              <Sparkles className="size-2.5" />
              {you.reputation} rep
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2 py-0.5 text-[10px] font-semibold text-ink-2">
              <Building2 className="size-2.5" />
              {you.fans.toLocaleString("en-IN")} fans
            </span>
          </div>
        </div>

        <ChevronRight className="mt-1 size-4 shrink-0 text-ink-3 transition group-hover:translate-x-0.5 group-hover:text-ink" />
      </div>

      {ms.next && (
        <div className="relative mt-3.5">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-medium text-ink-2">
              <Target className="size-3 text-brand" />
              Next: {ms.next.name}
            </span>
            <span className="font-semibold tabular-nums text-ink-3">
              {ms.remaining.toLocaleString("en-IN")} to go
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-card-2">
            <div
              className="ub-lb-progress h-full rounded-full bg-gradient-to-r from-brand to-ai"
              style={{ width: `${ms.progress}%` }}
            />
          </div>
        </div>
      )}
    </button>
  );
}

function LoadingBoard() {
  return (
    <div className="space-y-3 py-2">
      <div className="flex flex-col items-center gap-2 py-10 text-ink-3">
        <span className="relative flex size-14 items-center justify-center rounded-[16px] bg-gold/10 text-gold">
          <Trophy className="size-6" />
          <Loader2 className="absolute -right-1 -bottom-1 size-5 animate-spin text-brand" />
        </span>
        <p className="text-sm font-medium">Loading live rankings…</p>
      </div>
      <div className="space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-[4.5rem] animate-pulse rounded-[16px] border border-line bg-card-2/50"
            style={{ animationDelay: `${i * 0.08}s` }}
          />
        ))}
      </div>
    </div>
  );
}
