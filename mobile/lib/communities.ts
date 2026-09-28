import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

// Navy and gold only. One orange survived here because this list is indexed,
// not searched by name — the fifth slot never read as a colour choice.
const GRADS = ["#14406E", "#14406E", "#14406E", "#14406E", "#14406E", "#8A6A1F"];

const MEMBERSHIP: Record<string, Community["membership"]> = {
  public: "Public",
  Public: "Public",
  approval: "Approval Required",
  "Approval Required": "Approval Required",
  invite: "Invite Only",
  "Invite Only": "Invite Only",
  paid: "Paid",
  Paid: "Paid",
};

export type Community = {
  id: string;
  slug: string;
  name: string;
  members: string;
  memberCount: number;
  category: string;
  activity?: string;
  type?: string;
  blurb?: string;
  trust?: number;
  online?: string;
  founded?: string;
  location?: string;
  membership: "Public" | "Approval Required" | "Invite Only" | "Paid";
  avatarUrl?: string;
  coverUrl?: string;
  ownerId?: string;
  accent: string;
  joined?: boolean;
  /**
   * Official: platform-created or platform-endorsed, shown with a verified badge.
   * A database trigger pins the column for non-staff, so this can be trusted as it
   * arrives rather than re-checked here.
   */
  verified?: boolean;
  /** The district an official district community covers. */
  district?: string;
  /** The state that district sits in — what the directory groups by. */
  state?: string;
};

export type CommunityMember = {
  userId: string;
  role: string;
  badge?: string;
  name: string;
  roleLabel?: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
};

function kFmt(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(num);
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function communityPathSlug(c: Pick<Community, "slug" | "name" | "id">): string {
  return c.slug || slugify(c.name) || c.id;
}

function mapCommunity(r: Record<string, unknown>, i = 0, joinedIds?: Set<string>): Community {
  const id = s(r.id);
  const count = n(r.member_count);
  return {
    id,
    slug: s(r.slug) || id,
    name: s(r.name),
    memberCount: count,
    members: count ? kFmt(count) : s(r.members, "0"),
    category: s(r.category, "Community"),
    activity: s(r.activity) || undefined,
    type: s(r.type, "Industry") || undefined,
    blurb: s(r.blurb) || undefined,
    trust: n(r.trust_score) || undefined,
    online: r.online_count != null ? kFmt(n(r.online_count)) : undefined,
    founded: s(r.founded) || undefined,
    location: s(r.location) || undefined,
    membership: MEMBERSHIP[s(r.membership)] ?? "Public",
    avatarUrl: s(r.avatar_url) || undefined,
    coverUrl: s(r.cover_url) || undefined,
    ownerId: s(r.owner_id) || undefined,
    accent: GRADS[i % GRADS.length],
    joined: joinedIds?.has(id) ?? false,
    verified: r.verified === true,
    district: s(r.district) || undefined,
    state: s(r.state) || undefined,
  };
}

export async function fetchMyJoinedIds(): Promise<Set<string>> {
  const set = new Set<string>();
  if (!supabase) return set;
  const uid = await currentUserId();
  if (!uid) return set;
  const { data } = await supabase
    .from("community_members")
    .select("community_id")
    .eq("user_id", uid);
  for (const row of data ?? []) {
    set.add(s((row as { community_id: string }).community_id));
  }
  return set;
}

export async function fetchCommunities(): Promise<Community[]> {
  if (!supabase) return [];
  const joinedIds = await fetchMyJoinedIds();
  const { data, error } = await supabase
    .from("communities")
    .select("*")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    // The directory has to be complete: one row per district, ~700 at full
    // India coverage. A cap here drops whole districts with nothing on screen
    // to say so — which is exactly what an 80-row cap was about to do.
    .limit(1000);

  const rawRows = (error ? (await supabase.from("communities").select("*").is("deleted_at", null).limit(1000)).data ?? [] : (data ?? []))
    .filter((r) => (r as Record<string, unknown>).hidden !== true);

  // Guarantee unique IDs — prevents duplicated records from database joins/limits
  const seen = new Set<string>();
  const uniqueRows = rawRows.filter((r) => {
    const id = String((r as Record<string, unknown>).id || "");
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  return uniqueRows.map((r, i) => mapCommunity(r as Record<string, unknown>, i, joinedIds));
}

export async function fetchCommunityBySlug(slugOrId: string): Promise<Community | null> {
  if (!supabase || !slugOrId) return null;
  const joinedIds = await fetchMyJoinedIds();
  const safe = slugOrId.trim();

  const bySlug = await supabase.from("communities")
      .select("*")
      .is("deleted_at", null).eq("slug", safe).maybeSingle();
  if (bySlug.data) return mapCommunity(bySlug.data as Record<string, unknown>, 0, joinedIds);

  if (/^[0-9a-f-]{36}$/i.test(safe)) {
    const byId = await supabase.from("communities")
      .select("*")
      .is("deleted_at", null).eq("id", safe).maybeSingle();
    if (byId.data) return mapCommunity(byId.data as Record<string, unknown>, 0, joinedIds);
  }

  // Name slug match fallback
  const { data: all } = await supabase.from("communities")
      .select("*")
      .is("deleted_at", null).limit(100);
  const hit = (all ?? []).find((raw) => {
    const r = raw as Record<string, unknown>;
    return slugify(s(r.name)) === safe || s(r.slug) === safe || s(r.id) === safe;
  });
  return hit ? mapCommunity(hit as Record<string, unknown>, 0, joinedIds) : null;
}

export async function toggleJoinCommunity(
  communityId: string,
  currentlyJoined: boolean,
): Promise<{ error?: string; joined: boolean }> {
  if (!supabase) return { error: "Cloud is offline", joined: currentlyJoined };
  const uid = await currentUserId();
  if (!uid) return { error: "Sign in to join communities", joined: currentlyJoined };

  if (currentlyJoined) {
    const { error } = await supabase
      .from("community_members")
      .delete()
      .eq("community_id", communityId)
      .eq("user_id", uid);
    if (error) return { error: error.message, joined: true };
    await bumpMemberCount(communityId);
    return { joined: false };
  }

  const { error } = await supabase.from("community_members").upsert(
    { community_id: communityId, user_id: uid, role: "member" },
    { onConflict: "community_id,user_id" },
  );
  if (error) return { error: error.message, joined: false };
  await bumpMemberCount(communityId);
  return { joined: true };
}

async function bumpMemberCount(communityId: string) {
  if (!supabase) return;
  try {
    const { count } = await supabase
      .from("community_members")
      .select("*", { count: "exact", head: true })
      .eq("community_id", communityId);
    if (typeof count === "number") {
      await supabase.from("communities").update({ member_count: count }).eq("id", communityId);
    }
  } catch {
    /* ignore */
  }
}

/**
 * A community's members — bounded.
 *
 * District communities hold hundreds of members since the bulk import. The old
 * reader fetched every member row and then every profile in one `.in("id", ids)`
 * (a URL the gateway rejects, a payload the screen then rendered in full), which
 * is what froze and closed the app on opening a district. Now: all leadership,
 * the viewer's own row (the screen derives joined/admin from it), the newest
 * `limit` plain members, and profiles fetched in chunks. Never throws.
 */
export const MEMBER_PAGE = 150;

type MemberRow = { user_id: string; role: string; badge?: string | null };

export async function fetchCommunityMembers(
  communityId: string,
  limit = MEMBER_PAGE,
): Promise<CommunityMember[]> {
  const client = supabase;
  if (!client || !/^[0-9a-f-]{36}$/i.test(communityId)) return [];
  try {
    const uid = await currentUserId().catch(() => null);
    const base = () =>
      client.from("community_members").select("user_id, role, badge").eq("community_id", communityId);
    const [lead, plain, mine] = await Promise.all([
      base().neq("role", "member").limit(200),
      base().eq("role", "member").order("joined_at", { ascending: false }).limit(limit),
      uid ? base().eq("user_id", uid).limit(1) : Promise.resolve({ data: [] as MemberRow[] }),
    ]);
    const seen = new Set<string>();
    const rows: MemberRow[] = [];
    for (const r of [
      ...((mine.data ?? []) as MemberRow[]),
      ...((lead.data ?? []) as MemberRow[]),
      ...((plain.data ?? []) as MemberRow[]),
    ]) {
      const id = s(r?.user_id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      rows.push({ user_id: id, role: s(r.role, "member"), badge: r.badge });
    }
    if (!rows.length) return [];
    const ids = rows.map((r) => r.user_id);
    const byId = new Map<string, Record<string, unknown>>();
    for (let i = 0; i < ids.length; i += 100) {
      const { data: profiles } = await client
        .from("profiles")
        .select("id, name, role, company, city, avatar_url")
        .in("id", ids.slice(i, i + 100));
      for (const p of profiles ?? []) byId.set(s((p as { id: string }).id), p as Record<string, unknown>);
    }
    return rows.map((row) => {
      const p = byId.get(row.user_id) ?? {};
      return {
        userId: row.user_id,
        role: row.role,
        badge: row.badge ?? undefined,
        name: s(p.name) || "Member",
        roleLabel: p.role ? s(p.role) : undefined,
        company: p.company ? s(p.company) : undefined,
        city: p.city ? s(p.city) : undefined,
        avatarUrl: p.avatar_url ? s(p.avatar_url) : undefined,
      };
    });
  } catch {
    return [];
  }
}

export async function createCommunity(input: {
  name: string;
  blurb?: string;
  category?: string;
  type?: string;
  location?: string;
}): Promise<{ error?: string; community?: Community }> {
  if (!supabase) return { error: "Cloud is offline" };
  const uid = await currentUserId();
  if (!uid) return { error: "Sign in to create a community" };
  const name = input.name.trim();
  if (!name) return { error: "Name is required" };
  const slug = slugify(name) || `c-${Date.now()}`;

  const { data, error } = await supabase
    .from("communities")
    .insert({
      name,
      slug,
      blurb: input.blurb?.trim() || null,
      category: input.category?.trim() || "Community",
      type: input.type?.trim() || "Industry",
      location: input.location?.trim() || null,
      owner_id: uid,
      membership: "public",
      member_count: 1,
    })
    .select("*")
    .single();

  if (error || !data) return { error: error?.message || "Could not create" };

  await supabase.from("community_members").upsert(
    { community_id: s((data as { id: string }).id), user_id: uid, role: "owner" },
    { onConflict: "community_id,user_id" },
  );

  return {
    community: mapCommunity(data as Record<string, unknown>, 0, new Set([s((data as { id: string }).id)])),
  };
}

export async function updateCommunityRemote(
  id: string,
  patch: Partial<
    Pick<Community, "name" | "blurb" | "category" | "location" | "type" | "avatarUrl" | "coverUrl">
  >,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  const fields: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.name !== undefined) fields.name = patch.name.trim();
  if (patch.blurb !== undefined) fields.blurb = patch.blurb || null;
  if (patch.category !== undefined) fields.category = patch.category || null;
  if (patch.location !== undefined) fields.location = patch.location || null;
  if (patch.type !== undefined) fields.type = patch.type || null;
  if (patch.avatarUrl !== undefined) fields.avatar_url = patch.avatarUrl || null;
  if (patch.coverUrl !== undefined) fields.cover_url = patch.coverUrl || null;
  const { error } = await supabase.from("communities").update(fields).eq("id", id);
  return error ? { error: error.message } : {};
}

export async function deleteCommunityRemote(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  const soft = await supabase
    .from("communities")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);
  if (!soft.error) return {};
  const hard = await supabase.from("communities").delete().eq("id", id);
  return hard.error ? { error: hard.error.message } : {};
}
