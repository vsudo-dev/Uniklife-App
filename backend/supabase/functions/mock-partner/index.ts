/* mock-partner — a stand-in for the partner platform.
 *
 * WHY THIS EXISTS
 *
 * Two paths in user-sync cannot be tested without something on the other end:
 * `pull` (we call their list API) and outbound delivery (we POST to their
 * endpoint). Until the real partner is ready those were the only parts of the
 * system never exercised against a live HTTP peer — and "never actually run"
 * is not the same as "works".
 *
 * So this implements the contract from docs/PARTNER_SYNC.md, badly but
 * honestly: a list endpoint with an `updated_since` filter, and a receiver
 * that verifies our signature. Pointing a test connection at it exercises the
 * genuine network path, including auth headers, timeouts and JSON shape.
 *
 * It doubles as a reference: if the partner's engineers want to see exactly
 * what we expect, this is forty lines of it rather than a paragraph of prose.
 *
 * NOT FOR PRODUCTION USE. It holds a handful of fabricated members in memory,
 * authenticates nothing on the read path, and forgets everything when the
 * isolate restarts. It exists so the real paths can be proven before a real
 * partner is wired in, and should be deleted once one is.
 *
 *   GET  /users?updated_since=<iso>&limit=<n>  -> { data: [ ...members ] }
 *   POST /users/sync                           -> verifies webhook-signature
 */

import { corsHeaders, json, preflight } from "../_shared/cors.ts";
import { hmacSha256Hex } from "../_shared/integrations.ts";

/* Deliberately NOT the shape of any real partner — it uses different field
   names from our own columns precisely so the mapper has real work to do. */
const MEMBERS = [
  {
    member_ref: "MP-1001",
    login: "ravi_textiles",
    display_name: "Ravi Kumar",
    contact: { email_address: "ravi.mock@example.com", mobile_no: "+91 98765 43210" },
    programme: { level_code: "MSGB" },
    last_modified: "2026-09-21T05:00:00.000Z",
  },
  {
    member_ref: "MP-1002",
    login: "sita_agri",
    display_name: "Sita Devi",
    contact: { email_address: "sita.mock@example.com", mobile_no: "+91 90000 11111" },
    programme: { level_code: "VKM" },
    last_modified: "2026-09-21T06:00:00.000Z",
  },
  {
    // The one that must fail: a level nobody has declared.
    member_ref: "MP-1003",
    login: "bad_level",
    display_name: "Unmapped Level",
    contact: { email_address: "bad.mock@example.com", mobile_no: "+91 90000 22222" },
    programme: { level_code: "PLATINUM" },
    last_modified: "2026-09-21T06:10:00.000Z",
  },
];

/* There is deliberately no in-memory record of what we have been sent.
   The obvious version of this mock kept an array and exposed it for a test to
   assert against — which quietly does not work: each invocation may run in a
   fresh isolate, so the POST lands in one and the read happens in another,
   and the array is always empty. That produces a test that fails for a reason
   having nothing to do with the code under test.

   Delivery is instead made observable through the status code: a bad
   signature returns 401, which user-sync records as a failed delivery. So
   "did signing work end to end" is answered by whether the push reports sent
   or failed, which is the thing actually worth asserting. */

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;

  const url = new URL(req.url);
  // Supabase routes /functions/v1/mock-partner/<rest> to this function, so the
  // real path shape from the contract works unchanged.
  const path = url.pathname.replace(/^.*\/mock-partner\/?/, "").replace(/^\/+|\/+$/g, "");

  if (req.method === "GET" && path === "users") {
    const since = url.searchParams.get("updated_since");
    const limit = Number(url.searchParams.get("limit") ?? "50");
    const rows = MEMBERS.filter((m) => !since || m.last_modified > since).slice(0, limit);
    return json({ data: rows, count: rows.length });
  }

  if (req.method === "POST" && path === "users/sync") {
    const raw = await req.text();
    const secret = Deno.env.get("MOCK_PARTNER_SECRET") ?? "";
    const id = req.headers.get("webhook-id") ?? "";
    const ts = req.headers.get("webhook-timestamp") ?? "";
    const sig = (req.headers.get("webhook-signature") ?? "").split(",").pop()?.trim() ?? "";

    if (secret) {
      const expected = await hmacSha256Hex(secret, `${id}.${ts}.${raw}`);
      if (sig !== expected) return json({ error: "bad signature" }, 401);
    }
    // Echoed back so a caller can confirm what we parsed, without any
    // cross-invocation state that would not survive a fresh isolate.
    return json({ ok: true, received: JSON.parse(raw || "{}") });
  }

  // Anything else: a plain 200 so a reachability check has something to hit.
  return new Response(JSON.stringify({ ok: true, mock: true }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
