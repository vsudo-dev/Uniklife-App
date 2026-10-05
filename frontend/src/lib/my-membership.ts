"use client";

/**
 * The signed-in member's batch, membership and LMS access window.
 *
 * Reads `my_membership()` (migration 0276), which only ever answers for the caller.
 * `null` means "not known yet" — callers must treat that as "do not block", the same
 * rule `useMemberLevel` follows, so a gated course never flashes shut and then open.
 *
 * Mirrors `mobile/lib/my-membership.ts`.
 */

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

export type MyMembership = {
  tierKey: string;
  tierName: string;
  batchId: string | null;
  batchCode: string | null;
  /** ISO instant LMS access ends; null = no limit. */
  validUntil: string | null;
  expired: boolean;
  /** Special programmes (0280) the member is in and whose date has not passed: they grant access (0282). */
  groupIds: string[];
};

let cache: { uid: string; value: MyMembership | null } | null = null;

async function fetchMine(): Promise<{ uid: string; value: MyMembership | null } | null> {
  if (!supabase) return null;
  const { data: sess } = await supabase.auth.getSession();
  const uid = sess.session?.user.id;
  if (!uid) return null;
  if (cache?.uid === uid) return cache;
  const [{ data, error }, groups] = await Promise.all([supabase.rpc("my_membership"), supabase.rpc("my_access_groups")]);
  const groupIds = ((groups.data ?? []) as { group_id: string; expired?: boolean }[])
    .filter((g) => g.expired !== true)
    .map((g) => String(g.group_id));
  if (error || !data) return { uid, value: null };
  const d = data as {
    tier?: { key?: string; name?: string } | null;
    batch?: { id?: string; code?: string } | null;
    valid_until?: string | null;
    expired?: boolean;
  };
  const value: MyMembership = {
    tierKey: d.tier?.key ?? "general",
    tierName: d.tier?.name ?? "General",
    batchId: d.batch?.id ?? null,
    batchCode: d.batch?.code ?? null,
    validUntil: d.valid_until ?? null,
    expired: d.expired === true,
    groupIds,
  };
  cache = { uid, value };
  return cache;
}

/** Forget what was read — call after staff change this member's membership in the same session. */
export function resetMyMembership() {
  cache = null;
}

export function useMyMembership(): MyMembership | null {
  const [mine, setMine] = useState<MyMembership | null>(cache?.value ?? null);
  useEffect(() => {
    let live = true;
    void fetchMine().then((r) => {
      if (live) setMine(r?.value ?? null);
    });
    return () => {
      live = false;
    };
  }, []);
  return mine;
}
