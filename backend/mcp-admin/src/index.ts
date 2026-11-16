/**
 * Unikbiz Admin MCP — read-only platform data over MCP, gated by staff login.
 *
 * The shape: OAuthProvider owns the OAuth handshake (client registration,
 * /authorize, /token) and everything under /mcp is only reachable with a
 * valid grant from that handshake. `login.ts` is the one place identity is
 * decided — a Unikbiz staff email/password checked against
 * `has_platform_permission(uid, 'admin.access')`, the same gate the
 * admin-ops edge function uses. `mcp-server.ts` is the one place data is
 * read — every tool goes through the allowlist in `allowlist.ts`. Nothing
 * in this server can write to the database; the service-role key never
 * leaves the Worker.
 */
import { OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "agents/mcp/server";
import loginHandler from "./login";
import { createServer } from "./mcp-server";
import type { Env } from "./supabase";

/**
 * Built fresh per request rather than kept at module scope. The tradeoff
 * called out in Cloudflare's own docs — module-scope handlers preserve MCP
 * subscription/notification streams across requests — does not apply here:
 * every tool in mcp-server.ts is a one-shot read with no subscriptions, and
 * per-request construction is what lets `createServer(env)` close over this
 * request's actual environment instead of guessing at a shared one.
 */
const apiHandler = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const handler = createMcpHandler(() => createServer(env));
    return handler(request, env, ctx);
  },
};

export default new OAuthProvider({
  authorizeEndpoint: "/authorize",
  tokenEndpoint: "/token",
  clientRegistrationEndpoint: "/register",
  apiRoute: "/mcp",
  apiHandler,
  defaultHandler: loginHandler,
});
