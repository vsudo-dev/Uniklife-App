"use client";

/**
 * Official communities — creating them and toggling the badge.
 *
 * "Official" is `communities.verified`, and it is what members see as a verified
 * badge, so it is not something this file can be trusted to decide. A trigger pins
 * the column for anyone who is not staff (migration 0100), and the toggle goes
 * through p_community_set_official, which re-checks staff membership server-side and
 * writes the audit log. Everything here is therefore a convenience wrapper — bypassing
 * it gains nobody anything.
 *
 * The district is the other half. An official community may claim one district, and
 * imported users whose row names that district are added to it automatically. Only
 * one official community per district: the RPC reports which one already holds it
 * rather than letting the unique index raise a message with an index name in it.
 */

import { supabase } from "@/lib/supabase/client";

/** URL-safe slug, with a short random tail so two "Ernakulam Business" don't collide. */
function slugify(name: string): string {
  const root = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const tail = Math.random().toString(36).slice(2, 6);
  return `${root || "community"}-${tail}`;
}

export type NewOfficialCommunity = {
  name: string;
  district?: string;
  category?: string;
  blurb?: string;
  location?: string;
  avatarUrl?: string;
  coverUrl?: string;
  membership?: "public" | "approval_required" | "invite_only";
};

/**
 * Creates a community as the platform, already official.
 *
 * The creating admin is recorded as owner because the table requires one and a
 * community with no owner cannot be moderated through the normal owner paths. That is
 * a choice worth knowing about: if the admin's account is later deleted, owner_id goes
 * null and the community survives as an unowned official community, which is the
 * intended outcome for a platform-run group.
 */
export async function createOfficialCommunity(
  input: NewOfficialCommunity,
): Promise<{ id?: string; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const name = input.name.trim();
  if (!name) return { error: "Give the community a name" };

  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in required" };

  const district = input.district?.trim() || null;

  // Claiming a district that is taken is the one failure worth catching before the
  // insert: afterwards the community exists but silently owns no district, and the
  // admin has no way to tell from the list.
  if (district) {
    const { data: taken } = await supabase
      .from("communities")
      .select("name")
      .eq("verified", true)
      .is("deleted_at", null)
      .ilike("district", district)
      .maybeSingle();
    if (taken) {
      return { error: `${(taken as { name: string }).name} is already the official community for ${district}` };
    }
  }

  const { data, error } = await supabase
    .from("communities")
    .insert({
      owner_id: uid,
      created_by: uid,
      name,
      slug: slugify(name),
      category: input.category?.trim() || "Business",
      type: district ? "District" : "Official",
      blurb: input.blurb?.trim() || null,
      location: input.location?.trim() || district,
      avatar_url: input.avatarUrl?.trim() || null,
      cover_url: input.coverUrl?.trim() || null,
      district,
      membership: input.membership ?? "public",
      // Pinned to false by the trigger for anyone who is not staff, so a non-staff
      // caller reaching this line gets an ordinary community, not a forged badge.
      verified: true,
      member_count: 1,
    })
    .select("id")
    .single();

  if (error) return { error: error.message };
  const id = String((data as { id: string }).id);

  // Owner membership and a default channel, matching what a user-created community
  // gets — without these the community opens to an empty screen with no way to post.
  await supabase.from("community_members").insert({ community_id: id, user_id: uid, role: "owner" });
  await supabase.from("community_channels").insert({
    community_id: id,
    name: "general",
    kind: "text",
    position: 0,
  });

  return { id };
}

/**
 * Turns the Official badge on or off, and optionally sets the district.
 *
 * Pass district as undefined to leave it alone; pass "" to clear it.
 */
export async function setCommunityOfficial(
  id: string,
  verified: boolean,
  district?: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.rpc("p_community_set_official", {
    p_id: id,
    p_verified: verified,
    p_district: district === undefined ? null : district.trim(),
  });
  if (error) return { error: error.message };
  const r = (data ?? {}) as { ok?: boolean; error?: string };
  if (r.ok !== true) return { error: r.error || "Could not update this community" };
  return {};
}

/**
 * Hide or show a community in member-facing lists. Staff-only — the RPC
 * re-checks server-side, and the official guard pins the column for everyone
 * else. Membership and content are untouched: hiding is a directory decision,
 * not a suspension.
 */
export async function setCommunityHidden(
  id: string,
  hidden: boolean,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.rpc("p_community_set_hidden", {
    p_community: id,
    p_hidden: hidden,
  });
  if (error) return { error: error.message };
  const r = (data ?? {}) as { ok?: boolean; error?: string };
  if (r.ok !== true) return { error: r.error || "Could not update this community" };
  return {};
}

/**
 * Districts that already have an official community, so the admin can see what is
 * left to create before importing users for it.
 */
export async function listOfficialDistricts(): Promise<{ district: string; name: string; id: string }[]> {
  if (!supabase) return [];
  const { data } = await supabase
    .from("communities")
    .select("id, name, district")
    .eq("verified", true)
    .is("deleted_at", null)
    .not("district", "is", null)
    .order("district");
  return (data ?? []).map((r) => {
    const row = r as { id: string; name: string; district: string };
    return { id: String(row.id), name: String(row.name), district: String(row.district) };
  });
}
