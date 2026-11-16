/* Admin console data — real-only. No demo users, tickets, or fake metrics.
   Platform staff RBAC lives in platform_staff (see migration 0028).

   WHAT IS LEFT HERE, AND WHY IT IS SO LITTLE

   This file used to carry 52 exports. Most were mock rows for panels that
   have since gone DB-backed, and as each panel was converted its array was
   emptied to `[]` and left behind with a `@deprecated` note rather than
   deleted — so the file read as a data source while supplying nothing. The
   dead-code pass on 2026-09-22 removed 41 of them: every constant with no
   importer, plus the types that existed only to annotate those constants.

   What remains is the eleven symbols something actually imports:

     · `AdminUser` / `UserStatus` — the shared shape of a user row, used by
       users-admin, user-detail, course-access-modal and lib/admin-users.
     · the database and performance reference tables read by `sections.tsx`,
       which are static reference content rather than data (targets, scaling
       milestones, index kinds), not rows pretending to be live.
     · `TICKETS` / `TRANSACTIONS` — still empty, still imported. Kept because
       `sections.tsx` renders them; they are the last two waiting on a real
       source, and they should leave with the panel that reads them.
*/

import type { JourneyKey } from "@/lib/uniklife";

/** `suspended` is shown to staff as "On hold"; `deactivated` is closed-but-kept. */
export type UserStatus = "active" | "suspended" | "pending" | "banned" | "deactivated";

export const USER_STATUS_LABEL: Record<UserStatus, string> = {
  active: "active",
  pending: "pending",
  suspended: "on hold",
  deactivated: "deactivated",
  banned: "banned",
};

export type AdminUser = {
  id?: string;
  name: string;
  email: string;
  role: string;
  status: UserStatus;
  trust: number;
  /** THE member level. Mandatory on every real member; optional here only
      because a half-built row in the admin can exist before it is saved. */
  uniklifeJourney?: JourneyKey | null;
  joined: string;
  /** ISO created_at when loaded from Supabase */
  createdAt?: string;
  phone?: string;
  city?: string;
  company?: string;
  handle?: string;
  avatarUrl?: string;
  verified?: boolean;
  bio?: string;
  website?: string;
  /** Count of businesses owned or joined */
  businessCount?: number;
  /** Districts are how the import is organised and how community tagging is decided. */
  district?: string;
  /** From profiles.industry — what the imported sheet called the business type. */
  businessType?: string;
  /** Effective subscription tier: free / pro / max. */
  plan?: string;
  /** True when the plan was granted by an admin import rather than paid for. */
  planImported?: boolean;
  /** Batch / membership / LMS validity (member_memberships, migration 0276). */
  batchId?: string | null;
  batchCode?: string | null;
  membershipTier?: string;
  /** ISO instant the member's LMS access ends; null/undefined = no limit. */
  lmsValidUntil?: string | null;
};

/* ─────────────────────────────────────────────── support & payments ──
   Both empty and both still rendered by `sections.tsx`. They are the last
   two stubs in this file; when those panels get a real source, the constant
   and its type go with them. */

export type Ticket = {
  id: string;
  subject: string;
  user: string;
  priority: "Low" | "Medium" | "High" | "Urgent";
  status: "Open" | "Pending" | "Resolved";
  sla: string;
};

export const TICKETS: Ticket[] = [];

export type Txn = {
  id: string;
  user: string;
  amount: string;
  kind: string;
  status: "Success" | "Refunded" | "Failed" | "Disputed";
  time: string;
};

export const TRANSACTIONS: Txn[] = [];

/* ──────────────────────────────────────────── database reference ──
   Static reference content for the Database panel: what the platform runs
   on and what it is aiming at. Deliberately not live metrics — the em-dashes
   are honest placeholders, not failed reads. */

export type DbTable = { name: string; rows: string; size: string; part: string };

export const DB_TABLES: DbTable[] = [
  { name: "users", rows: "—", size: "—", part: "—" },
  { name: "posts", rows: "—", size: "—", part: "—" },
  { name: "products", rows: "—", size: "—", part: "—" },
  { name: "messages", rows: "—", size: "—", part: "—" },
  { name: "businesses", rows: "—", size: "—", part: "—" },
];

export type DbService = { name: string; role: string; status: "Healthy" | "Planned"; detail: string };

export const DB_SERVICES: DbService[] = [
  { name: "PostgreSQL", role: "Primary · OLTP", status: "Healthy", detail: "Managed Postgres" },
  { name: "Object storage", role: "Media", status: "Healthy", detail: "Buckets" },
  { name: "Auth", role: "Identity", status: "Healthy", detail: "Email / OTP" },
];

export const PERF_GOALS = [
  { label: "Simple query", target: "< 20ms", now: "—", ok: true },
  { label: "Search", target: "< 100ms", now: "—", ok: true },
  { label: "Feed", target: "< 150ms", now: "—", ok: true },
];

export const SCALING = [
  { at: "10K users", plan: "Single database", current: true },
  { at: "100K users", plan: "Read replica" },
  { at: "1M users", plan: "Partitioning" },
];

export const PARTITIONS = [
  { table: "messages", by: "Monthly (when needed)" },
  { table: "analytics_events", by: "Daily (when needed)" },
];

export const INDEX_KINDS = ["Primary key", "Foreign key", "Composite", "GIN", "Vector (hnsw)"];

/* ────────────────────────────────────────────────── video security ──
   The ladder the video settings panel explains. Reference content. */

export type SecurityLevel = 1 | 2 | 3 | 4;

export const SECURITY_LEVELS: { level: SecurityLevel; name: string; tone: string; features: string[] }[] = [
  { level: 1, name: "Public", tone: "muted", features: ["No protection", "Direct playback"] },
  { level: 2, name: "Private", tone: "info", features: ["Signed URLs", "Expiry", "Domain lock"] },
  { level: 3, name: "Premium", tone: "warning", features: ["Token authentication", "Encrypted HLS"] },
  { level: 4, name: "Enterprise", tone: "success", features: ["Short-lived tokens", "Watermark", "Playback analytics"] },
];
