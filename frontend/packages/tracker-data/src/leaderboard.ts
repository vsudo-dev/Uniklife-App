"use client";

import { useMemo } from "react";
import type { LeaderboardRow } from "@uniklife/tracker-core";
import { useTracker } from "./provider";
import { useProfiles } from "./profiles";
import { useQuery } from "./use-query";

export type LeaderboardEntry = LeaderboardRow & {
  rank: number;
  name: string;
  avatarUrl: string | null;
  handle: string | null;
  you: boolean;
};

/**
 * The tracker board: aggregates only (see migration 0214), names resolved
 * through the host's profile port. Ranked by score, densest rank (1,2,2,4…
 * is avoided — ties share the rank and the next rank skips ahead).
 */
export function useLeaderboard() {
  const { config, userId } = useTracker();
  const enabled = config.features.leaderboard;
  const db = config.ports.db;

  const q = useQuery<LeaderboardRow[]>(
    userId && enabled ? `leaderboard:${config.program.key}:${userId}` : null,
    () => db.rpc<LeaderboardRow[]>("leaderboard", {}),
    { ttlMs: 60_000 },
  );

  const rows = useMemo(() => q.data ?? [], [q.data]);
  const profiles = useProfiles(rows.map((r) => r.user_id));

  const entries = useMemo<LeaderboardEntry[]>(() => {
    let rank = 0;
    let prev = -1;
    return rows.map((r, i) => {
      if (r.score !== prev) {
        rank = i + 1;
        prev = r.score;
      }
      const p = profiles.data?.[r.user_id];
      return {
        ...r,
        rank,
        name: p?.name ?? "Member",
        avatarUrl: p?.avatarUrl ?? null,
        handle: p?.handle ?? null,
        you: r.user_id === userId,
      };
    });
  }, [rows, profiles.data, userId]);

  const you = useMemo(() => entries.find((e) => e.you) ?? null, [entries]);

  return {
    loading: q.loading || profiles.loading,
    error: q.error,
    entries,
    you,
    refetch: q.refetch,
  };
}
