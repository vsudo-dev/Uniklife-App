"use client";

/**
 * Client for the `user-sync` edge function — partner member synchronisation.
 *
 * Everything here is a thin call into the function. None of the sync logic
 * lives on the client on purpose: the mapper enforces the syncable-column
 * allowlist and refuses unmapped values, and both of those are security
 * boundaries. A client-side copy would be a second implementation to keep in
 * step, and the one that drifts is always the one that lets something through.
 */

import { supabase } from "@/lib/supabase/client";

export type SyncConnection = {
  id: string;
  key: string;
  name: string;
  base_url: string | null;
  push_path: string;
  direction: "in" | "out" | "both";
  active: boolean;
  auth_secret_ref: string | null;
  hmac_secret_ref: string | null;
  max_rows_per_run: number;
  notes: string | null;
  created_at: string;
};

export type FieldMap = {
  target: string;
  source: string;
  value_map?: string;
  required?: boolean;
  default?: string;
};

export type MappingDoc = { fields: FieldMap[] };

export type ConnectionCheck = { name: string; ok: boolean; detail: string };

export type PreviewRow = {
  index: number;
  values: Record<string, string | null>;
  errors: string[];
};

/** The five member levels, lowest first. Mirrors the DB check constraint. */
export const MEMBER_LEVELS = ["boss", "ubm", "msgb", "sip", "vkm"] as const;

/** Columns a mapping may target. The function re-checks this server-side. */
export const SYNCABLE_COLUMNS = [
  "handle",
  "name",
  "email",
  "phone",
  "uniklife_journey",
  "city",
  "company",
] as const;

export const COLUMN_LABELS: Record<string, string> = {
  handle: "Username",
  name: "Full name",
  email: "Email",
  phone: "Mobile",
  uniklife_journey: "Member level",
  city: "City",
  company: "Company",
};

async function call<T>(body: Record<string, unknown>): Promise<{ data?: T; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("user-sync", { body });
  const row = (data ?? {}) as { error?: string } & T;
  if (error) return { error: row?.error || error.message || "Request failed" };
  if (row?.error) return { error: row.error };
  return { data: row };
}

export async function listConnections() {
  return call<{ connections: SyncConnection[] }>({ action: "list_connections" });
}

export async function saveConnection(c: Partial<SyncConnection>) {
  return call<{ connection: SyncConnection }>({ action: "save_connection", ...c });
}

export async function deleteConnection(id: string) {
  return call<{ ok: true }>({ action: "delete_connection", id });
}

export async function testConnection(connectionId: string) {
  return call<{ ok: boolean; checks: ConnectionCheck[] }>({
    action: "test_connection",
    connection_id: connectionId,
  });
}

export async function saveMapping(connectionId: string, direction: "in" | "out", mapping: MappingDoc) {
  return call<{ ok: true; errors: string[]; warnings: string[] }>({
    action: "save_mapping",
    connection_id: connectionId,
    direction,
    mapping,
  });
}

export async function saveValueMap(
  connectionId: string,
  mapName: string,
  entries: { external_value: string; local_value: string }[],
) {
  return call<{ ok: true; count: number }>({
    action: "save_value_map",
    connection_id: connectionId,
    map_name: mapName,
    entries,
  });
}

export async function saveOwnership(connectionId: string, owners: Record<string, string>) {
  return call<{ ok: true; count: number }>({
    action: "save_ownership",
    connection_id: connectionId,
    owners,
  });
}

/** Run a mapping against a sample payload without writing anything. */
export async function previewMapping(
  connectionId: string,
  sample: unknown,
  mapping?: MappingDoc,
) {
  return call<{ results: PreviewRow[]; errors: string[]; warnings: string[] }>({
    action: "preview",
    connection_id: connectionId,
    sample,
    ...(mapping ? { mapping } : {}),
  });
}

/** Propose a mapping from a real partner payload. */
export async function suggestMapping(sample: unknown) {
  return call<{ mapping: MappingDoc; notes: string[]; source: string }>({
    action: "suggest_mapping",
    sample,
  });
}

export async function pullNow(connectionId: string) {
  return call<{ total: number; applied: number; skipped: number; failed: number; failures: { external_id: string; reason: string }[] }>({
    action: "pull",
    connection_id: connectionId,
  });
}

export async function pushNow(connectionId: string) {
  return call<{ enqueued: number; sent: number; failed: number; dead: number }>({
    action: "push",
    connection_id: connectionId,
  });
}

export async function processInbound() {
  return call<{ total: number; applied: number; skipped: number; failed: number }>({
    action: "process_inbound",
  });
}

export async function listConflicts() {
  return call<{ conflicts: Record<string, unknown>[] }>({ action: "conflicts" });
}

export async function listDeadLetters() {
  return call<{ dead_letters: Record<string, unknown>[] }>({ action: "dead_letters" });
}

export async function listOutboundQueue() {
  return call<{ queue: Record<string, unknown>[] }>({ action: "outbound_queue" });
}

/** Put a failed payload back on the normal queue after fixing the cause. */
export async function replayDeadLetter(id: string) {
  return call<{ ok: true; direction: "in" | "out" }>({ action: "replay", id });
}

/** Decide a contested field. Choosing "remote" actually writes their value. */
export async function resolveConflict(id: string, keep: "local" | "remote") {
  return call<{ ok: true; kept: string }>({ action: "resolve_conflict", id, keep });
}

/**
 * The partner's level vocabulary, confirmed 2026-09-21: BOSS, UBM, MSGB, SIP,
 * VKM — the same five words this platform uses.
 *
 * Because they match, no value map is strictly needed: the mapper recognises
 * the five canonical names directly, case- and whitespace-insensitively. This
 * list exists for the admin screen, so the vocabulary is visible and can be
 * extended the day the partner introduces a sixth level or renames one.
 *
 * Adding a row here does not relax anything. A value that is neither in the
 * map nor one of the five still fails its record rather than defaulting —
 * which is why "MSCB" is deliberately absent: it was a misremembering of MSGB,
 * not a level, and mapping it would be inventing a rule nobody asked for.
 */
export const LEVEL_MAP_DRAFT: { external_value: string; local_value: string }[] = [
  { external_value: "BOSS", local_value: "boss" },
  { external_value: "UBM", local_value: "ubm" },
  { external_value: "MSGB", local_value: "msgb" },
  { external_value: "SIP", local_value: "sip" },
  { external_value: "VKM", local_value: "vkm" },
];

/** The URL a partner posts their webhooks to. */
export function receiveUrl(connectionKey: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return `${base}/functions/v1/user-sync?receive=${encodeURIComponent(connectionKey)}`;
}
