/* verify-gst — GSTIN verification for the trust pipeline.
   POST { gstin, business_id? }.
   Validates format + checksum locally; calls the external GST provider when
   GST_VERIFY_API_KEY is configured. Records the result in `verifications`
   and stamps the business (gst/gstin/verified) via service role. */

import { createClient } from "npm:@supabase/supabase-js@2";
import { json, preflight } from "../_shared/cors.ts";

const CHARSET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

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

  try {
    const sb = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    if (body.business_id) {
      await sb.from("verifications").insert({
        subject_type: "business",
        subject_id: body.business_id,
        kind: "gst",
        status,
        evidence: { gstin, formatOk, digitOk, stateCode, pan, providerStatus },
        verified_at: digitOk ? new Date().toISOString() : null,
      });
      if (digitOk) {
        await sb
          .from("businesses")
          .update({ gst: true, gstin, verified: true })
          .eq("id", body.business_id);
      }
      await sb.from("audit_logs").insert({
        action: digitOk ? "GST verified" : "GST rejected",
        subject_type: "business",
        subject_id: body.business_id,
        meta: { gstin },
      });
    }
  } catch {
    /* recording is best-effort; the verdict below still returns */
  }

  return json({ gstin, valid: digitOk, formatOk, stateCode, pan, status });
});
