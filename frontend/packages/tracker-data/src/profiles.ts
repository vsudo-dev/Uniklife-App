"use client";

import type { ProfileSummary } from "@uniklife/tracker-core";
import { useTracker } from "./provider";
import { useQuery } from "./use-query";

/** Names and avatars for a set of user ids, through the host's profile port. */
export function useProfiles(ids: string[]) {
  const { config } = useTracker();
  const sorted = Array.from(new Set(ids)).sort();
  const key = sorted.length ? `profiles:${sorted.join(",")}` : null;
  return useQuery<Record<string, ProfileSummary>>(key, () => config.ports.profiles.getMany(sorted), { ttlMs: 300_000 });
}

export function useProfile(id: string | null) {
  const q = useProfiles(id ? [id] : []);
  return { profile: id ? (q.data?.[id] ?? null) : null, loading: q.loading };
}
