/**
 * The whole safety boundary of this server, in one file.
 *
 * Every tool reads through `ALLOWED_TABLES` — there is no path from an MCP
 * tool call to an arbitrary SQL string or an un-allowlisted table/column.
 * Adding a table here is a deliberate, reviewable decision, not something a
 * caller (human or model) can talk the server into at request time. Columns
 * are named explicitly rather than `select("*")` so a column added to the
 * live schema later does not silently start flowing through here.
 *
 * Verified against the live Unikbiz schema on 2026-09-18.
 */
export type TableConfig = {
  /** What this table is, shown to the caller via the list_tables tool. */
  description: string;
  /** Exact columns readable through this server — never `*`. */
  columns: readonly string[];
  /** Column results are ordered by, newest first, when no filter picks one. */
  defaultOrder: string;
};

export const ALLOWED_TABLES = {
  profiles: {
    description: "User profiles — the people on the platform.",
    columns: [
      "id", "handle", "name", "role", "company", "city", "district", "state",
      "country", "email", "phone", "verified", "trust_score", "trust_level",
      "account_status", "uniklife_enrolled", "uniklife_journey",
      "available_for_work", "industry", "created_at", "updated_at",
    ],
    defaultOrder: "created_at.desc",
  },
  businesses: {
    description: "Businesses — storefronts owned by a profile.",
    columns: [
      "id", "owner_id", "name", "slug", "category", "city", "district",
      "status", "published", "verified", "trust_score", "plan_key",
      "plan_valid_until", "health_score", "follower_count", "phone", "email",
      "gstin", "created_at", "updated_at",
    ],
    defaultOrder: "created_at.desc",
  },
  business_members: {
    description: "Who belongs to which business, and in what role.",
    columns: ["id", "business_id", "user_id", "role", "status", "created_at"],
    defaultOrder: "created_at.desc",
  },
  communities: {
    description: "Communities / clubs (district groups, interest clubs).",
    columns: [
      "id", "owner_id", "name", "slug", "type", "category", "membership",
      "location", "district", "state", "member_count", "online_count",
      "verified", "hidden", "trust_score", "created_at", "updated_at",
    ],
    defaultOrder: "created_at.desc",
  },
  community_members: {
    description: "Community membership rows.",
    columns: ["community_id", "user_id", "role", "badge", "joined_at"],
    defaultOrder: "joined_at.desc",
  },
  events: {
    description: "Events, meetups and webinars.",
    columns: [
      "id", "host_id", "host_business_id", "host_name", "title", "slug",
      "starts_at", "ends_at", "mode", "city", "venue", "price", "capacity",
      "seats_left", "attendee_count", "category", "admin_status",
      "community_id", "is_published", "created_at",
    ],
    defaultOrder: "starts_at.desc",
  },
  courses: {
    description: "LMS courses.",
    columns: [
      "id", "author_id", "title", "slug", "mentor_name", "level", "price",
      "currency", "is_free", "learner_count", "status", "category",
      "published_at", "review_count", "created_at", "updated_at",
    ],
    defaultOrder: "created_at.desc",
  },
  payments: {
    description: "Plan grant payment records (amounts and status only — no card data is stored, ever).",
    columns: [
      "id", "user_id", "email", "plan_key", "cycle", "amount_inr",
      "discount_inr", "currency", "status", "gateway_vendor", "coupon_code",
      "method", "created_at",
    ],
    defaultOrder: "created_at.desc",
  },
  platform_staff: {
    description: "Platform staff roster (who has admin access).",
    columns: [
      "id", "user_id", "role_id", "status", "full_name", "designation",
      "department_id", "last_active_at", "last_login_at", "created_at",
    ],
    defaultOrder: "created_at.desc",
  },
  audit_logs: {
    description: "Admin action audit trail.",
    columns: [
      "id", "actor_id", "action", "subject_type", "subject_id", "reason",
      "created_at",
    ],
    defaultOrder: "created_at.desc",
  },
} as const satisfies Record<string, TableConfig>;

export type AllowedTable = keyof typeof ALLOWED_TABLES;

export function isAllowedTable(table: string): table is AllowedTable {
  return Object.prototype.hasOwnProperty.call(ALLOWED_TABLES, table);
}
