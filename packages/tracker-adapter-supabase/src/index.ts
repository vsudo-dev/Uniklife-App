/**
 * @uniklife/tracker-adapter-supabase — the module's ports on supabase-js.
 *
 * The host passes its own client. The adapter never creates one, so there is
 * exactly one auth session in the app. Every table call goes through
 * `.schema(schema)` so the module's tables never have to live in `public`.
 */

import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type {
  AuthPort,
  DbPort,
  ProfilePort,
  ProfileSummary,
  Query,
  TrackerRole,
  TrackerRpc,
  TrackerTable,
} from "@uniklife/tracker-core";

/* ------------------------------------------------------------------ db */

// supabase-js's builder types are generated per-schema; the module's tables are
// not in the host's generated types, so the builder is used untyped here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyBuilder = any;

function applyFilters(b: AnyBuilder, q?: Query): AnyBuilder {
  let out = b;
  for (const f of q?.filters ?? []) {
    if (f.op === "eq") out = out.eq(f.col, f.value);
    else if (f.op === "in") out = out.in(f.col, f.value);
    else if (f.op === "gte") out = out.gte(f.col, f.value);
    else if (f.op === "lte") out = out.lte(f.col, f.value);
    else if (f.op === "is") out = out.is(f.col, f.value);
  }
  return out;
}

function fail(error: { message?: string; details?: string } | null, what: string): never {
  throw new Error(error?.message ? `${what}: ${error.message}` : `${what} failed`);
}

export function supabaseDbPort(client: SupabaseClient, opts: { schema?: string } = {}): DbPort {
  const schema = opts.schema ?? "tracker";
  const from = (table: TrackerTable): AnyBuilder => (client.schema(schema) as AnyBuilder).from(table);

  return {
    async select<T>(table: TrackerTable, q?: Query): Promise<T[]> {
      let b = applyFilters(from(table).select("*"), q);
      if (q?.order) b = b.order(q.order.col, { ascending: q.order.ascending ?? true });
      if (q?.limit) b = b.limit(q.limit);
      const { data, error } = await b;
      if (error) fail(error, `select ${table}`);
      return (data ?? []) as T[];
    },
    async upsert<T>(table: TrackerTable, rows: Partial<T>[], onConflict?: string): Promise<T[]> {
      const { data, error } = await from(table).upsert(rows, onConflict ? { onConflict } : undefined).select("*");
      if (error) fail(error, `upsert ${table}`);
      return (data ?? []) as T[];
    },
    async insert<T>(table: TrackerTable, rows: Partial<T>[]): Promise<T[]> {
      const { data, error } = await from(table).insert(rows).select("*");
      if (error) fail(error, `insert ${table}`);
      return (data ?? []) as T[];
    },
    async update<T>(table: TrackerTable, patch: Partial<T>, q: Query): Promise<void> {
      const { error } = await applyFilters(from(table).update(patch), q);
      if (error) fail(error, `update ${table}`);
    },
    async remove(table: TrackerTable, q: Query): Promise<void> {
      const { error } = await applyFilters(from(table).delete(), q);
      if (error) fail(error, `delete ${table}`);
    },
    async rpc<T>(fn: TrackerRpc, args: Record<string, unknown>): Promise<T> {
      const { data, error } = await (client.schema(schema) as AnyBuilder).rpc(fn, args);
      if (error) fail(error, fn);
      return data as T;
    },
    subscribe(table, filter, cb) {
      let channel: RealtimeChannel | null = client
        .channel(`tracker:${table}:${filter ? `${filter.col}=${filter.value}` : "all"}:${Math.random().toString(36).slice(2, 8)}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema,
            table,
            ...(filter ? { filter: `${filter.col}=eq.${filter.value}` } : {}),
          },
          () => cb(),
        )
        .subscribe();
      return () => {
        if (channel) void client.removeChannel(channel);
        channel = null;
      };
    },
  };
}

/* ---------------------------------------------------------------- auth */

export type RoleResolver = (client: SupabaseClient, userId: string) => Promise<TrackerRole[]>;

/**
 * Reads the session from the host's client. `resolveRoles` is the host's own
 * lookup (a permission RPC, a staff table, anything); the default is member.
 */
export function supabaseAuthPort(client: SupabaseClient, opts: { resolveRoles?: RoleResolver } = {}): AuthPort {
  let userId: string | null = null;
  let roles: TrackerRole[] = ["member"];
  const listeners = new Set<() => void>();

  void client.auth.getSession().then(({ data }) => {
    const next = data.session?.user?.id ?? null;
    if (next !== userId) {
      userId = next;
      listeners.forEach((l) => l());
    }
  });
  client.auth.onAuthStateChange((_evt, session) => {
    const next = session?.user?.id ?? null;
    if (next !== userId) {
      userId = next;
      if (!next) roles = ["member"];
      listeners.forEach((l) => l());
    }
  });

  return {
    userId: () => userId,
    roles: () => roles,
    async refreshRoles() {
      if (!userId) {
        const { data } = await client.auth.getSession();
        userId = data.session?.user?.id ?? null;
      }
      if (!userId) return (roles = ["member"]);
      if (!opts.resolveRoles) return (roles = ["member"]);
      try {
        const r = await opts.resolveRoles(client, userId);
        roles = r.length ? r : ["member"];
      } catch {
        roles = ["member"];
      }
      return roles;
    },
    onChange(cb) {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
}

/* ------------------------------------------------------------- profiles */

export type ProfileMapping = {
  table?: string;
  /** Column names in the host's profile table. */
  columns?: { id?: string; name?: string; avatar?: string; handle?: string };
};

export function supabaseProfilePort(client: SupabaseClient, mapping: ProfileMapping = {}): ProfilePort {
  const table = mapping.table ?? "profiles";
  const c = { id: "id", name: "full_name", avatar: "avatar_url", handle: "handle", ...(mapping.columns ?? {}) };
  const cols = Array.from(new Set([c.id, c.name, c.avatar, c.handle])).join(",");

  async function getMany(ids: string[]): Promise<Record<string, ProfileSummary>> {
    if (ids.length === 0) return {};
    const { data, error } = await (client.from(table) as AnyBuilder).select(cols).in(c.id, ids);
    if (error) fail(error, "profiles");
    const out: Record<string, ProfileSummary> = {};
    for (const row of (data ?? []) as Record<string, unknown>[]) {
      const id = String(row[c.id]);
      out[id] = {
        id,
        name: (row[c.name] as string) || "Member",
        avatarUrl: (row[c.avatar] as string) || null,
        handle: (row[c.handle] as string) || null,
      };
    }
    return out;
  }

  return {
    getMany,
    async get(id) {
      return (await getMany([id]))[id] ?? null;
    },
  };
}
