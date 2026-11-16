"use client";

/* Special programmes (migration 0280): courses open only to hand-picked groups of members,
   each member with their own end date. Admin writes go through the admin-ops edge function;
   the learner side reads its own rows through my_access_groups() / my_course_group_access().
   See docs/special-programmes.md. Mirrored for the app in mobile/lib. */

import { useEffect, useState } from "react";
import { invokeAdminOps } from "@/lib/admin-ops";
import { supabase } from "@/lib/supabase/client";

export type AccessGroup = {
  id: string;
  name: string;
  description: string | null;
  defaultValidUntil: string | null;
  defaultValidMonths: number | null;
  active: boolean;
  members: number;
  activeMembers: number;
  expired: number;
  expiring30d: number;
  courses: { id: string; title: string; status: string }[];
};

export type AccessGroupMember = {
  userId: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  avatarUrl: string | null;
  validUntil: string | null;
  source: string;
  addedAt: string;
  addedByName: string | null;
};

/* ------------------------------------------------------------------ admin reads */

/** Just id + name, for pickers (the course editor). Staff-only by row-level rules. */
export async function fetchAccessGroupNames(): Promise<{ id: string; name: string; active: boolean }[]> {
  if (!supabase) return [];
  const { data } = await supabase.from("access_groups").select("id, name, active").order("name");
  return (data ?? []).map((g) => ({ id: String(g.id), name: String(g.name), active: g.active !== false }));
}

export async function fetchAccessGroups(): Promise<{ groups: AccessGroup[]; error?: string }> {
  const { data, error } = await invokeAdminOps<{ groups: Record<string, unknown>[] }>({ action: "group_list" });
  if (error || !data) return { groups: [], error: error ?? "Could not load programmes" };
  return {
    groups: (data.groups ?? []).map((g) => ({
      id: String(g.id),
      name: String(g.name),
      description: (g.description as string | null) ?? null,
      defaultValidUntil: (g.default_valid_until as string | null) ?? null,
      defaultValidMonths: g.default_valid_months == null ? null : Number(g.default_valid_months),
      active: g.active !== false,
      members: Number(g.members ?? 0),
      activeMembers: Number(g.active_members ?? 0),
      expired: Number(g.expired ?? 0),
      expiring30d: Number(g.expiring_30d ?? 0),
      courses: (g.courses as AccessGroup["courses"]) ?? [],
    })),
  };
}

export async function fetchGroupMembers(groupId: string): Promise<{ members: AccessGroupMember[]; error?: string }> {
  const { data, error } = await invokeAdminOps<{ members: Record<string, unknown>[] }>({ action: "group_members", group_id: groupId });
  if (error || !data) return { members: [], error: error ?? "Could not load members" };
  return {
    members: (data.members ?? []).map((m) => ({
      userId: String(m.user_id),
      name: (m.name as string | null) ?? null,
      email: (m.email as string | null) ?? null,
      phone: (m.phone as string | null) ?? null,
      avatarUrl: (m.avatar_url as string | null) ?? null,
      validUntil: (m.valid_until as string | null) ?? null,
      source: String(m.source ?? "manual"),
      addedAt: String(m.added_at ?? ""),
      addedByName: (m.adder_name as string | null) ?? null,
    })),
  };
}

/* ------------------------------------------------------------------ admin writes */

export type GroupInput = {
  name?: string;
  description?: string;
  defaultValidUntil?: string;
  defaultValidMonths?: string | number | null;
  active?: boolean;
};

export async function saveAccessGroup(id: string | null, f: GroupInput): Promise<{ id?: string; error?: string }> {
  const fields: Record<string, unknown> = {};
  if (f.name !== undefined) fields.name = f.name;
  if (f.description !== undefined) fields.description = f.description;
  if (f.active !== undefined) fields.active = f.active;
  if (f.defaultValidUntil !== undefined) fields.default_valid_until = f.defaultValidUntil;
  if (f.defaultValidMonths !== undefined) fields.default_valid_months = f.defaultValidMonths === null ? "" : String(f.defaultValidMonths);
  const { data, error } = await invokeAdminOps<{ id?: string }>({ action: "group_save", group_id: id, fields });
  return { id: data?.id, error };
}

export async function deleteAccessGroup(id: string): Promise<{ error?: string }> {
  const { error } = await invokeAdminOps({ action: "group_delete", group_id: id });
  return { error };
}

/** The date to give: a day (any accepted format), N months from today, no limit, or nothing
    (new members get the programme's default, existing members keep theirs). */
export type GroupDate = { validUntil?: string; validityMonths?: number; clearValidity?: boolean };

export async function addGroupMembers(
  groupId: string,
  userIds: string[],
  date: GroupDate,
  source: "manual" | "bulk" = "manual",
): Promise<{ added?: number; updated?: number; unchanged?: number; error?: string }> {
  const { data, error } = await invokeAdminOps<{ added: number; updated: number; unchanged: number }>({
    action: "group_add_members",
    group_id: groupId,
    user_ids: [...new Set(userIds)],
    valid_until: date.validUntil ?? "",
    validity_months: date.validityMonths ?? "",
    clear_validity: date.clearValidity === true,
    source,
  });
  if (error || !data) return { error: error ?? "Could not add" };
  return { added: data.added, updated: data.updated, unchanged: data.unchanged };
}

export async function setGroupValidity(groupId: string, userIds: string[], date: GroupDate): Promise<{ updated?: number; error?: string }> {
  const { data, error } = await invokeAdminOps<{ updated: number }>({
    action: "group_set_validity",
    group_id: groupId,
    user_ids: userIds,
    valid_until: date.validUntil ?? "",
    validity_months: date.validityMonths ?? "",
    clear_validity: date.clearValidity === true,
  });
  if (error || !data) return { error: error ?? "Could not save" };
  return { updated: data.updated };
}

export async function removeGroupMembers(groupId: string, userIds: string[]): Promise<{ removed?: number; error?: string }> {
  const { data, error } = await invokeAdminOps<{ removed: number }>({ action: "group_remove_members", group_id: groupId, user_ids: userIds });
  if (error || !data) return { error: error ?? "Could not remove" };
  return { removed: data.removed };
}

export type ImportRow = { email?: string; phone?: string; name?: string; valid_until?: string; group?: string };
export type ImportStatus = "add" | "already" | "not_found" | "conflict" | "invalid" | "duplicate";
export type ImportOutcome = {
  row: number;
  email: string;
  phone: string;
  name: string;
  group: string;
  new_group?: boolean;
  status: ImportStatus;
  reason?: string;
  matched_name?: string | null;
  matched_by?: "email" | "phone";
  valid_until?: string | null;
  current_valid_until?: string | null;
  date_change?: boolean;
};
export type ImportResult = {
  dry_run: boolean;
  counts: Record<ImportStatus | "date_changes", number>;
  new_groups?: string[];
  created_groups?: string[];
  added?: number;
  updated?: number;
  rows: ImportOutcome[];
};

export async function importGroupMembers(
  rows: ImportRow[],
  opts: { groupId?: string | null; dryRun: boolean; createGroups: boolean },
): Promise<{ data?: ImportResult; error?: string }> {
  return invokeAdminOps<ImportResult>({
    action: "group_import",
    rows,
    group_id: opts.groupId ?? null,
    dry_run: opts.dryRun,
    create_groups: opts.createGroups,
  });
}

/** Loose header matching for the import mapping. */
export const GROUP_IMPORT_FIELDS: { key: keyof ImportRow; label: string; aliases: string[] }[] = [
  { key: "email", label: "Email", aliases: ["email", "e-mail", "email address", "mail", "email id"] },
  { key: "phone", label: "Mobile", aliases: ["mobile", "phone", "mobile number", "phone number", "whatsapp", "contact", "mobile no", "phone no"] },
  { key: "name", label: "Name (preview only)", aliases: ["name", "full name", "username", "user name", "member", "member name"] },
  { key: "valid_until", label: "Valid till", aliases: ["valid till", "valid until", "validity", "expiry", "expiry date", "expires", "access until", "end date", "valid upto", "valid up to"] },
  { key: "group", label: "Programme", aliases: ["programme", "program", "group", "batch", "special programme", "special program", "batch name", "group name"] },
];

export function guessGroupMapping(header: string[]): Record<keyof ImportRow, number> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const h = header.map(norm);
  const out = {} as Record<keyof ImportRow, number>;
  for (const f of GROUP_IMPORT_FIELDS) {
    out[f.key] = h.findIndex((x) => f.aliases.includes(x));
    if (out[f.key] < 0) out[f.key] = h.findIndex((x) => f.aliases.some((a) => x.includes(a)));
  }
  return out;
}

/* ------------------------------------------------------------------ learner side */

export type MyGroup = { groupId: string; name: string; validUntil: string | null; expired: boolean };

let mineCache: { uid: string; value: MyGroup[] } | null = null;

async function fetchMyGroups(): Promise<MyGroup[] | null> {
  if (!supabase) return null;
  const { data: sess } = await supabase.auth.getSession();
  const uid = sess.session?.user.id;
  if (!uid) return [];
  if (mineCache?.uid === uid) return mineCache.value;
  const { data, error } = await supabase.rpc("my_access_groups");
  if (error) return null;
  const value = ((data ?? []) as { group_id: string; name: string; valid_until: string | null; expired: boolean }[]).map((g) => ({
    groupId: g.group_id,
    name: g.name,
    validUntil: g.valid_until,
    expired: g.expired === true,
  }));
  mineCache = { uid, value };
  return value;
}

/** The caller's programmes; null = not known yet (never block on it). */
export function useMyGroups(): MyGroup[] | null {
  const [v, setV] = useState<MyGroup[] | null>(mineCache?.value ?? null);
  useEffect(() => {
    let live = true;
    void fetchMyGroups().then((r) => live && setV(r));
    return () => {
      live = false;
    };
  }, []);
  return v;
}

/** The caller's access to one special course, from their own group rows: the latest end date
    across the course's groups they are in (null validUntil = no limit). null = not special, or
    not a member, or not known yet. */
export function groupAccessFor(
  course: { audienceGroups?: string[] },
  mine: MyGroup[] | null,
): { validUntil: string | null; expired: boolean; groups: string[] } | null {
  if (!course.audienceGroups?.length || !mine) return null;
  const rows = mine.filter((g) => course.audienceGroups!.includes(g.groupId));
  if (!rows.length) return null;
  const unlimited = rows.some((r) => !r.validUntil);
  const latest = unlimited ? null : rows.map((r) => r.validUntil!).sort().at(-1) ?? null;
  return { validUntil: latest, expired: rows.every((r) => r.expired), groups: rows.map((r) => r.name) };
}
