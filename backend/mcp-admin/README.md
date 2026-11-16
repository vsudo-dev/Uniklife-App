# Unikbiz Admin MCP

A remote MCP server exposing **read-only** Unikbiz platform data (users,
businesses, communities, events, courses, payments, staff, audit logs) to
MCP clients — Claude, Claude Code, or anything else that speaks MCP over
HTTP with OAuth.

## Why it's built this way

- **Read-only, and structurally so.** Every tool goes through an explicit
  allowlist of tables and columns in `src/allowlist.ts`. There is no
  `run_sql` tool and no `select("*")` anywhere — a table or column has to be
  added to the allowlist on purpose before a tool can ever return it, and
  nothing in this server holds a code path that can write.
- **Gated by real Unikbiz staff accounts**, not a separate login system.
  `src/login.ts` is the entire authentication boundary: a staff member signs
  in with the same Supabase Auth email/password they already have, and the
  server checks `has_platform_permission(uid, 'admin.access')` — the exact
  gate `supabase/functions/admin-ops` uses today. No account, no access;
  account without `admin.access`, no access either.
- **The service-role key never leaves the Worker.** It lives as a secret,
  used only inside `src/supabase.ts`'s guarded query functions. No MCP tool,
  no client, no token issued by this server ever carries it.
- **Standard OAuth 2.1**, via `@cloudflare/workers-oauth-provider` — the
  same mechanism Cloudflare's own remote MCP servers use, so any MCP client
  (Claude Code's `/mcp`, Claude Desktop, etc.) can register and connect
  without bespoke client-side plumbing.

## Tools

| Tool | What it does |
|---|---|
| `list_tables` | Every readable table, its description and its columns. Call this first. |
| `list_rows` | Paged, filtered reads from one allowlisted table. |
| `get_row` | One row by id. |
| `platform_stats` | Quick counts — users, businesses, communities, events, courses. |

## One-time setup

1. **Install dependencies**
   ```
   cd mcp-admin
   npm install
   ```

2. **Create the KV namespace** the OAuth provider uses to store grants,
   tokens and registered clients:
   ```
   npx wrangler kv namespace create OAUTH_KV
   ```
   Paste the returned `id` into `wrangler.jsonc` (`kv_namespaces[0].id`).

3. **Set secrets** (never committed — these go straight to Cloudflare):
   ```
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   npx wrangler secret put SUPABASE_ANON_KEY
   ```
   Values are the same ones already in the repo's `.env.local`:
   `SUPABASE_URL` ← `NEXT_PUBLIC_SUPABASE_URL`,
   `SUPABASE_SERVICE_ROLE_KEY` ← `SUPABASE_SERVICE_ROLE_KEY`,
   `SUPABASE_ANON_KEY` ← `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (Supabase's
   newer name for the anon/publishable key — same thing, works the same way
   against the `/auth/v1/*` endpoints this server calls).

4. **Deploy**
   ```
   npm run deploy
   ```
   Wrangler prints the Worker's URL, e.g.
   `https://unikbiz-admin-mcp.<your-subdomain>.workers.dev`.

## Local development

Copy `.dev.vars.example` to `.dev.vars` and fill in real values (this file
is gitignored), then:
```
npm run dev
```
`wrangler dev --local` emulates KV locally, so no real Cloudflare resources
are touched.

## Connecting a client

**Claude Code:**
```
claude mcp add unikbiz-admin --url https://unikbiz-admin-mcp.<your-subdomain>.workers.dev/mcp
```
The first tool call triggers the OAuth flow in a browser — sign in with a
Unikbiz staff account. Every client that connects registers itself
separately (dynamic client registration) and gets its own grant; revoking
one doesn't affect another.

**Any other MCP client:** point it at
`https://unikbiz-admin-mcp.<your-subdomain>.workers.dev/mcp` — it will
discover the OAuth endpoints (`/authorize`, `/token`, `/register`) via
standard MCP OAuth discovery.

## Extending the allowlist

To expose another table, add it to `ALLOWED_TABLES` in `src/allowlist.ts`
with an explicit column list — never `["*"]`. That's the only file that
needs to change; `list_rows`/`get_row` pick it up automatically. Treat this
addition with the same care as a new admin-panel view: anything listed here
is readable by anyone who can pass the staff login.

## What this deliberately does not do

- **No writes.** Granting plans, removing members, deleting anything —
  that's `admin-ops`'s job, reached from the admin panel, not this server.
- **No raw SQL.** A caller (human or model) cannot ask this server to run
  an arbitrary query; only the curated `list_rows`/`get_row` shape exists.
- **No cross-account grant sharing.** Each MCP client that authorizes gets
  its own token; there's no "sign in once, every tool everywhere has it."
