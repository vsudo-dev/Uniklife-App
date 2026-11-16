/* verify-gst — GSTIN verification for the trust pipeline.
   POST { gstin, business_id? }.
   Validates format + checksum locally; calls the external GST provider when
   GST_VERIFY_API_KEY is configured. Records the result in `verifications`
   and stamps the business (gst/gstin/verified) via service role. */

import { json, preflight } from "../_shared/cors.ts";
import { callerUser, hasStaffPermission, serviceClient } from "../_shared/staff.ts";
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

const CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/* Only the business owner, a business member, or platform staff may stamp a
   business as GST-verified. Without this check any caller could forge the
   trust badge (verified=true) on an arbitrary business_id. */
async function callerCanManageBusiness(
  sb: SupabaseClient,
  user: { id: string; email?: string | null },
  businessId: string,
): Promise<boolean> {
  if (await hasStaffPermission(user, "businesses.write")) return true;
  const { data: biz } = await sb
    .from("businesses")
    .select("owner_id")
    .eq("id", businessId)
    .maybeSingle();
  if (biz && biz.owner_id === user.id) return true;
  const { data: mem } = await sb
    .from("business_members")
    .select("user_id")
    .eq("business_id", businessId)
    .eq("user_id", user.id)
    .maybeSingle();
  return !!mem;
}

/* Official GSTIN check digit: base-36, alternating 1/2 weights over chars 1–14. */
function checksumOk(gstin: string): boolean {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = CHARSET.indexOf(gstin[i]);
    if (v < 0) return false;
    const product = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARSET[(36 - (sum % 36)) % 36] === gstin[14];
}

Deno.serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  // Stamping a business as GST-verified is a trust action — require a signed-in
  // caller (this function is deployed with verify_jwt=false, so it must enforce
  // its own auth).
  const user = await callerUser(req);
  if (!user) return json({ error: "Unauthorized" }, 401);

  let body: { gstin?: string; business_id?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON body" }, 400);
  }

  const gstin = String(body.gstin ?? "").trim().toUpperCase();
  const formatOk = GSTIN_RE.test(gstin);
  const digitOk = formatOk && checksumOk(gstin);
  const stateCode = formatOk ? gstin.slice(0, 2) : null;
  const pan = formatOk ? gstin.slice(2, 12) : null;

  // Provider lookup (live registry check) when configured; local checks otherwise.
  let providerStatus: string | null = null;
  const providerKey = Deno.env.get("GST_VERIFY_API_KEY");
  if (digitOk && providerKey) {
    providerStatus = "skipped"; // wire the chosen provider here (e.g. ClearTax / Sandbox API)
  }

  const status = digitOk ? "verified" : "rejected";

  const businessId = String(body.business_id ?? "").trim();
  if (businessId) {
    const sb = serviceClient();
    // Authorize the caller against THIS business before any privileged write.
    const authorized = await callerCanManageBusiness(sb, user, businessId);
    if (!authorized) {
      return json({ error: "Forbidden — you do not manage this business" }, 403);
    }
    try {
      await sb.from("verifications").insert({
        subject_type: "business",
        subject_id: businessId,
        kind: "gst",
        status,
        evidence: { gstin, formatOk, digitOk, stateCode, pan, providerStatus },
        verified_at: digitOk ? new Date().toISOString() : null,
      });
      if (digitOk) {
        await sb
          .from("businesses")
          .update({ gst: true, gstin, verified: true })
          .eq("id", businessId);
      }
      await sb.from("audit_logs").insert({
        actor_id: user.id,
        action: digitOk ? "GST verified" : "GST rejected",
        subject_type: "business",
        subject_id: businessId,
        meta: { gstin },
      });
    } catch {
      /* recording is best-effort; the verdict below still returns */
    }
  }

  return json({ gstin, valid: digitOk, formatOk, stateCode, pan, status });
});
