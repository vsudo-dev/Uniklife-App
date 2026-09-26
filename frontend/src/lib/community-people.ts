/**
 * People you already share communities with.
 *
 * The count is what makes the suggestion worth showing — "3 mutual
 * communities" is a reason, "you might know" is not — so it is computed in one
 * SQL round trip (migration 0115) rather than by pulling every membership row
 * into the browser and grouping it there.
 */

import { supabase } from "@/lib/supabase/client";

export type CommunityPeer = {
  id: string;
  name: string;
  handle?: string;
  avatarUrl?: string;
  role?: string;
  company?: string;
  city?: string;
  verified: boolean;
  trust?: number;
  /** How many communities this person and the viewer are both in. */
  mutual: number;
  /** Up to three of those community names, for the tooltip / meta line. */
  sharedNames: string[];
};

type Row = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : "");
const n = (v: unknown): number => (typeof v === "number" ? v : Number(v) || 0);

export async function fetchCommunityPeers(limit = 6): Promise<CommunityPeer[]> {
  if (!supabase) return [];
  try {
    const { data, error } = await supabase.rpc("community_peers", { p_limit: limit });
    if (error || !Array.isArray(data)) return [];
    return (data as Row[])
      .map((r) => ({
        id: s(r.user_id),
        name: s(r.name) || "Member",
        handle: s(r.handle) || undefined,
        avatarUrl: s(r.avatar_url) || undefined,
        role: s(r.role) || undefined,
        company: s(r.company) || undefined,
        city: s(r.city) || undefined,
        verified: r.verified === true,
        trust: n(r.trust_score) || undefined,
        mutual: n(r.mutual_communities),
        sharedNames: Array.isArray(r.shared_names) ? (r.shared_names as string[]) : [],
      }))
      .filter((p) => p.id);
  } catch {
    return [];
  }
}
