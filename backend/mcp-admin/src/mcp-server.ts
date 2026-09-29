/**
 * The tool surface — five tools, every one of them read-only, every one of
 * them going through the allowlist in `allowlist.ts` and the guarded
 * PostgREST client in `supabase.ts`. There is deliberately no `run_sql`
 * tool: a table earns a place here by being added to the allowlist, not by
 * a caller asking nicely.
 */
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { ALLOWED_TABLES } from "./allowlist";
import { getRow, listRows, platformStats, type Env, type SimpleFilter } from "./supabase";

const tableNames = Object.keys(ALLOWED_TABLES) as [string, ...string[]];

const filterSchema = z
  .object({
    column: z.string().describe("A column on the target table."),
    op: z.enum(["eq", "ilike", "gte", "lte"]).describe(
      "eq = exact match, ilike = case-insensitive contains (wrap the value in %…%), gte/lte = date or number comparison.",
    ),
    value: z.union([z.string(), z.number()]),
  })
  .describe("One filter clause. Repeat in the array for AND-combined filters.");

export function createServer(env: Env) {
  const server = new McpServer({
    name: "unikbiz-admin",
    version: "1.0.0",
  });

  server.registerTool(
    "list_tables",
    {
      description:
        "List every table this server can read, with what it holds and its columns. Call this first — it is the ground truth for what list_rows/get_row will accept.",
      inputSchema: {},
    },
    async () => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            Object.fromEntries(
              Object.entries(ALLOWED_TABLES).map(([name, cfg]) => [
                name,
                { description: cfg.description, columns: cfg.columns },
              ]),
            ),
            null,
            2,
          ),
        },
      ],
    }),
  );

  server.registerTool(
    "list_rows",
    {
      description:
        "Read rows from one allowlisted Uniklife table, with optional filters, paging and ordering. Read-only — this can never write.",
      inputSchema: {
        table: z.enum(tableNames).describe("One of the tables from list_tables."),
        filters: z.array(filterSchema).optional(),
        limit: z.number().int().min(1).max(100).optional().describe("Default 20, max 100."),
        offset: z.number().int().min(0).optional(),
        order: z
          .string()
          .optional()
          .describe('e.g. "created_at.desc" or "name.asc" — defaults to the table\'s natural order.'),
      },
    },
    async ({ table, filters, limit, offset, order }) => {
      const { rows, count } = await listRows(env, table, {
        filters: filters as SimpleFilter[] | undefined,
        limit,
        offset,
        order,
      });
      return {
        content: [
          { type: "text" as const, text: JSON.stringify({ table, total: count, returned: rows.length, rows }, null, 2) },
        ],
      };
    },
  );

  server.registerTool(
    "get_row",
    {
      description: "Read one row by id from an allowlisted table.",
      inputSchema: {
        table: z.enum(tableNames),
        id: z.string().describe("The row's id (uuid)."),
      },
    },
    async ({ table, id }) => {
      const row = await getRow(env, table, id);
      return {
        content: [{ type: "text" as const, text: row ? JSON.stringify(row, null, 2) : `No row in "${table}" with id ${id}.` }],
      };
    },
  );

  server.registerTool(
    "platform_stats",
    {
      description: "Quick platform-wide counts: users, businesses, communities, events, courses.",
      inputSchema: {},
    },
    async () => {
      const stats = await platformStats(env);
      return { content: [{ type: "text" as const, text: JSON.stringify(stats, null, 2) }] };
    },
  );

  return server;
}
