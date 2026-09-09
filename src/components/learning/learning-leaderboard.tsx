"use client";

import { useCallback, useEffect, useState } from "react";
import { Flame, Loader2, Medal, Trophy, Zap } from "@/components/ui/icons";
import {
  fetchLearningLeaderboard,
  fetchMyLearningScore,
  type LearningLeaderEntry,
  type MyLearningScore,
} from "@/lib/lms";
import {
  LMS_STATS_EVENT,
  loadLearningStats,
  type LearningStats,
} from "@/lib/learning-gamification";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/**
 * Learning-only leaderboard (not the global Uniklife reputation board).
 * Ranked by LMS points / streaks synced to learning_scores.
 */
export function LearningLeaderboard({
  limit = 12,
  compact = false,
  className,
}: {
  limit?: number;
  compact?: boolean;
  className?: string;
}) {
  const authUser = useStore((s) => s.authUser);
  const [rows, setRows] = useState<LearningLeaderEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [local, setLocal] = useState<LearningStats>(() => loadLearningStats());
  /** DB-derived score for the "You" strip — matches the ranked rows exactly. */
  const [myScore, setMyScore] = useState<MyLearningScore | null>(null);
  const me = {
    points: myScore?.points ?? local.points,
    streak: myScore?.streak ?? local.streak,
    lessonsCompleted: myScore?.lessonsCompleted ?? local.lessonsCompleted,
  };

  const reload = useCallback(async () => {
    try {
      setLocal(loadLearningStats());
      // Scores are derived server-side, so we only read. (The old code fired an
      // unawaited upsert of localStorage here and then raced this SELECT — the
      // board showed stale values, or zeros from a cold browser.)
      const [list, mine] = await Promise.all([
        fetchLearningLeaderboard(limit),
        authUser?.id ? fetchMyLearningScore(authUser.id) : Promise.resolve(null),
      ]);
      setRows(list);
      setMyScore(mine);
    } finally {
      setLoading(false); // never strand the spinner on a rejected fetch
    }
  }, [limit, authUser?.id]);

  useEffect(() => {
    void reload();
    const onStats = () => {
      setLocal(loadLearningStats());
      void reload();
    };
    window.addEventListener(LMS_STATS_EVENT, onStats);
    const onVis = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener(LMS_STATS_EVENT, onStats);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reload]);

  const meRank = rows.find((r) => r.userId === authUser?.id);

  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-learn/15 bg-card shadow-soft",
        className,
      )}
    >
      <div className="border-b border-line bg-gradient-to-br from-learn/[0.09] via-card to-card px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-learn/12 text-learn">
            <Trophy className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[10.5px] font-bold tracking-[0.1em] text-learn uppercase">
              Learning leaderboard
            </p>
            <p className="text-[13px] font-extrabold tracking-tight text-ink">
              Top learners this season
            </p>
          </div>
        </div>
        {!compact && (
          <p className="mt-2 text-[11.5px] leading-snug text-ink-3">
            +4 pts per lesson · +30 pts per course · streak days from daily completions.
          </p>
        )}
      </div>

      {/* Your score strip — live local stats */}
      <div className="flex items-center gap-3 border-b border-line bg-bg/50 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold tracking-wide text-ink-3 uppercase">You</p>
          <p className="text-[13px] font-extrabold tabular-nums text-ink">
            {meRank ? `#${meRank.rank}` : "—"} · {me.points} pts
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-learn/10 px-2 py-0.5 text-[11px] font-bold text-learn">
          <Flame className="size-3" /> {me.streak}d
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-learn/10 px-2 py-0.5 text-[11px] font-bold text-learn">
          <Zap className="size-3" /> {me.lessonsCompleted} lessons
        </span>
      </div>

      {loading ? (
        <div className="flex justify-center py-10 text-ink-3">
          <Loader2 className="size-6 animate-spin text-learn" />
        </div>
      ) : rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-[12.5px] text-ink-3">
          Complete a lesson (Mark complete) to earn points and appear on the board.
        </p>
      ) : (
        <ol className={cn("divide-y divide-line/70", compact ? "max-h-72 overflow-y-auto" : "")}>
          {rows.map((r) => {
            const isMe = r.userId === authUser?.id;
            return (
              <li
                key={r.userId}
                className={cn(
                  "flex items-center gap-3 px-4 py-2.5",
                  isMe && "bg-learn/[0.06]",
                )}
              >
                <RankBadge rank={r.rank} />
                <div className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-learn/10 text-[12px] font-extrabold text-learn">
                  {r.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.avatarUrl} alt="" className="size-full object-cover" />
                  ) : (
                    (r.name || "?").slice(0, 1).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold text-ink">
                    {r.name}
                    {isMe ? (
                      <span className="ml-1.5 text-[10px] font-bold text-learn">You</span>
                    ) : null}
                  </p>
                  <p className="text-[11px] font-medium text-ink-3">
                    {r.lessonsCompleted} lessons
                    {r.coursesCompleted > 0 ? ` · ${r.coursesCompleted} courses` : ""}
                    {r.streak > 0 ? ` · ${r.streak}d streak` : ""}
                  </p>
                </div>
                <span className="shrink-0 text-[13px] font-extrabold tabular-nums text-learn">
                  {r.points}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return (
      <span className="flex size-7 items-center justify-center rounded-lg bg-amber-400/20 text-amber-600">
        <Medal className="size-3.5" />
      </span>
    );
  }
  if (rank === 2) {
    return (
      <span className="flex size-7 items-center justify-center rounded-lg bg-slate-300/30 text-[11px] font-extrabold text-slate-600">
        2
      </span>
    );
  }
  if (rank === 3) {
    return (
      <span className="flex size-7 items-center justify-center rounded-lg bg-orange-400/20 text-[11px] font-extrabold text-orange-700">
        3
      </span>
    );
  }
  return (
    <span className="flex size-7 items-center justify-center text-[11px] font-bold tabular-nums text-ink-3">
      {rank}
    </span>
  );
}
