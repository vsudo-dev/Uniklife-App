/**
 * The one thing standing between the internet and this server's data: a
 * plain Unikbiz staff login. No third-party IdP, no separate account system
 * — the same Supabase Auth credential a staff member already has, checked
 * against the same `has_platform_permission(uid, 'admin.access')` gate
 * `admin-ops` uses. Get past this once per MCP client and the OAuth grant
 * (short-lived access token + longer-lived refresh, both opaque, stored in
 * OAUTH_KV) is what that client presents on every tool call after.
 */
import type { AuthRequest, OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import { isActiveStaff, type Env as SupabaseEnv } from "./supabase";

type Env = SupabaseEnv & { OAUTH_PROVIDER: OAuthHelpers };

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function loginPage(opts: { authRequestB64: string; clientName: string; error?: string }): string {
  return `<!doctype html>
<html><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Uniklife Admin — Sign in</title>
<style>
  body { font-family: system-ui, sans-serif; background: #0b1220; color: #e8ecf4; display: flex;
         align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
  form { background: #131c2e; padding: 32px; border-radius: 16px; width: 320px; max-width: 90vw; }
  h1 { font-size: 17px; margin: 0 0 4px; }
  p.sub { color: #8b96ab; font-size: 13px; margin: 0 0 20px; }
  label { display: block; font-size: 12px; color: #8b96ab; margin: 14px 0 6px; }
  input[type=email], input[type=password] {
    width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 8px;
    border: 1px solid #2a3550; background: #0e1626; color: #e8ecf4; font-size: 14px;
  }
  button { margin-top: 20px; width: 100%; padding: 11px; border-radius: 8px; border: none;
           background: #2f6feb; color: #fff; font-weight: 700; font-size: 14px; cursor: pointer; }
  .err { color: #ff6b6b; font-size: 12.5px; margin-top: 12px; }
</style></head>
<body>
  <form method="POST">
    <h1>Uniklife Admin</h1>
    <p class="sub">${escapeHtml(opts.clientName)} is requesting read access to platform data. Sign in with your staff account.</p>
    <input type="hidden" name="auth_request" value="${escapeHtml(opts.authRequestB64)}" />
    <label>Email</label>
    <input type="email" name="email" required autofocus />
    <label>Password</label>
    <input type="password" name="password" required />
    <button type="submit">Sign in &amp; authorize</button>
    ${opts.error ? `<p class="err">${escapeHtml(opts.error)}</p>` : ""}
  </form>
</body></html>`;
}

const CSP =
  "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'";

export async function handleAuthorize(request: Request, env: Env): Promise<Response> {
  let authRequest: AuthRequest;
  try {
    authRequest = await env.OAUTH_PROVIDER.parseAuthRequest(request);
  } catch (err) {
    return new Response(err instanceof Error ? err.message : "Invalid authorization request", { status: 400 });
  }

  // The client only carries an id at this point; its registered name reads
  // better on the consent screen than a raw id string does.
  const client = await env.OAUTH_PROVIDER.lookupClient(authRequest.clientId).catch(() => null);
  const clientName = client?.clientName || authRequest.clientId || "An MCP client";
  const authRequestB64 = btoa(JSON.stringify(authRequest));
  return new Response(loginPage({ authRequestB64, clientName }), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": CSP },
  });
}

export async function handleLoginSubmit(request: Request, env: Env): Promise<Response> {
  const form = await request.formData();
  const email = String(form.get("email") ?? "");
  const password = String(form.get("password") ?? "");
  const authRequestB64 = String(form.get("auth_request") ?? "");

  let authRequest: AuthRequest;
  try {
    authRequest = JSON.parse(atob(authRequestB64)) as AuthRequest;
  } catch {
    return new Response("Malformed authorization request — start over from your MCP client.", { status: 400 });
  }

  const reRender = (error: string) =>
    new Response(
      loginPage({ authRequestB64, clientName: authRequest.clientId ?? "An MCP client", error }),
      { status: 401, headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": CSP } },
    );

  // Supabase Auth's own password grant — no custom auth code to get wrong.
  // Every call out to Supabase is wrapped: a DNS hiccup or an outage should
  // land the visitor back on this form with a plain-English message, not an
  // unhandled exception turned into a bare Workers 500.
  let session: { access_token: string };
  try {
    const tokenRes = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { apikey: env.SUPABASE_ANON_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (!tokenRes.ok) {
      /* Only a real credentials refusal is "incorrect password". Anything else
         (a rotated or disabled API key, a disabled email/password provider,
         rate limiting) used to show the same message, which sent a staff
         member with the right password round in circles. Say what it is. */
      const body = (await tokenRes.json().catch(() => ({}))) as { error_code?: string; msg?: string; message?: string };
      const code = body.error_code ?? "";
      if (code === "invalid_credentials" || code === "invalid_grant") {
        return reRender("Incorrect email or password.");
      }
      if (code === "email_not_confirmed") {
        return reRender("This email is not confirmed yet — confirm it in Uniklife first.");
      }
      if (tokenRes.status === 429 || code === "over_request_rate_limit") {
        return reRender("Too many attempts — wait a minute and try again.");
      }
      console.error("mcp-admin password grant failed", tokenRes.status, code, body.msg ?? body.message);
      return reRender(`Sign-in service error (${tokenRes.status}${code ? " " + code : ""}). Your password may be fine — tell the platform admin.`);
    }
    session = (await tokenRes.json()) as { access_token: string };
  } catch {
    return reRender("Could not reach Uniklife sign-in right now — try again in a moment.");
  }

  let staff: Awaited<ReturnType<typeof isActiveStaff>>;
  try {
    staff = await isActiveStaff(env, session.access_token);
  } catch {
    return reRender("Could not verify staff access right now — try again in a moment.");
  }
  if (!staff.ok) {
    return reRender("That account does not have Uniklife admin access.");
  }

  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request: authRequest,
    userId: staff.userId!,
    metadata: { label: staff.email ?? staff.userId! },
    scope: authRequest.scope ?? [],
    props: { userId: staff.userId, email: staff.email },
  });

  return Response.redirect(redirectTo, 302);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === "GET") return handleAuthorize(request, env);
    if (request.method === "POST") return handleLoginSubmit(request, env);
    return new Response("Method not allowed", { status: 405 });
  },
};
