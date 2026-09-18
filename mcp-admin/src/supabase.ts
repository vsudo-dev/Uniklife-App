/**
 * A deliberately narrow PostgREST client — reads only, allowlisted tables
 * only, no raw SQL. Every request goes through `fetch()` to Supabase's REST
 * endpoint with the service-role key, which is why this server never hands
 * that key to a caller: it stays server-side, in a Worker secret, and every
 * MCP tool that wants data goes through the functions below instead of ever
 * touching the key directly.
 */
import { ALLOWED_TABLES, isAllowedTable, type AllowedTable } from "./allowlist";

export type Env = {
  SUPABASE_URL: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  SUPABASE_ANON_KEY: string;
  OAUTH_KV: KVNamespace;
};

export class SupabaseReadError extends Error {}

function restHeaders(env: Env) {
  return {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json",
  };
}

/**
 * A tight, allowlisted subset of PostgREST's filter syntax — one operator
 * per call, always against a column this table actually exposes. Nothing
 * here can build a column or operator from an arbitrary string the way a
 * hand-rolled SQL WHERE clause could.
 */
export type SimpleFilter = {
  column: string;
  op: "eq" | "ilike" | "gte" | "lte";
  value: string | number;
};

function assertColumn(table: AllowedTable, column: string) {
  const columns: readonly string[] = ALLOWED_TABLES[table].columns;
  if (!columns.includes(column)) {
    throw new SupabaseReadError(
      `Column "${column}" is not readable on "${table}". Readable columns: ${ALLOWED_TABLES[table].columns.join(", ")}`,
    );
  }
}

export async function listRows(
  env: Env,
  table: string,
  opts: { filters?: SimpleFilter[]; limit?: number; offset?: number; order?: string } = {},
): Promise<{ rows: unknown[]; count: number | null }> {
  if (!isAllowedTable(table)) {
    throw new SupabaseReadError(
      `"${table}" is not on the read allowlist. Call list_tables to see what's available.`,
    );
  }
  const cfg = ALLOWED_TABLES[table];
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);
  const order = opts.order ?? cfg.defaultOrder;
  if (order) {
    // `order` can be a comma-separated list ("created_at.desc,name.asc") —
    // checking only the first clause let every clause after the first
    // comma reach PostgREST unvalidated, which could sort (not return, but
    // still leak something via inference) by a column outside the
    // allowlist. Every clause is checked now, not just the first.
    for (const clause of order.split(",")) {
      const orderCol = clause.split(".")[0]?.trim() ?? "";
      assertColumn(table, orderCol);
    }
  }

  const params = new URLSearchParams();
  params.set("select", cfg.columns.join(","));
  if (order) params.set("order", order);
  for (const f of opts.filters ?? []) {
    assertColumn(table, f.column);
    params.append(f.column, `${f.op}.${f.value}`);
  }

  const url = `${env.SUPABASE_URL}/rest/v1/${table}?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      ...restHeaders(env),
      Range: `${offset}-${offset + limit - 1}`,
      Prefer: "count=exact",
    },
  });
  if (!res.ok) {
    throw new SupabaseReadError(`Supabase read failed (${res.status}): ${await res.text()}`);
  }
  const rows = (await res.json()) as unknown[];
  const range = res.headers.get("content-range"); // "0-19/1234"
  const count = range?.includes("/") ? Number(range.split("/")[1]) : null;
  return { rows, count: Number.isFinite(count) ? count : null };
}

export async function getRow(env: Env, table: string, id: string): Promise<unknown | null> {
  const { rows } = await listRows(env, table, {
    filters: [{ column: "id", op: "eq", value: id }],
    limit: 1,
  });
  return rows[0] ?? null;
}

/** A small set of platform-wide counts — exact numbers, no row data. */
export async function platformStats(env: Env): Promise<Record<string, number | null>> {
  const tables: AllowedTable[] = ["profiles", "businesses", "communities", "events", "courses"];
  const entries = await Promise.all(
    tables.map(async (t) => {
      const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${t}?select=id`, {
        headers: { ...restHeaders(env), Range: "0-0", Prefer: "count=exact" },
      });
      const range = res.headers.get("content-range");
      const count = range?.includes("/") ? Number(range.split("/")[1]) : null;
      return [t, Number.isFinite(count) ? count : null] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/** Checks a Supabase auth access token belongs to an active platform staff account. */
export async function isActiveStaff(env: Env, accessToken: string): Promise<{ ok: boolean; userId?: string; email?: string }> {
  const userRes = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: `Bearer ${accessToken}` },
  });
  if (!userRes.ok) return { ok: false };
  const user = (await userRes.json()) as { id: string; email?: string };

  const permRes = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/has_platform_permission`, {
    method: "POST",
    headers: restHeaders(env),
    body: JSON.stringify({ perm: "admin.access", uid: user.id }),
  });
  if (!permRes.ok) return { ok: false, userId: user.id, email: user.email };
  const allowed = (await permRes.json()) as boolean;
  return { ok: allowed === true, userId: user.id, email: user.email };
}
