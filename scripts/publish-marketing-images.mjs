/**
 * Publish the landing page's photography to R2.
 *
 * WHY THIS EXISTS. The redesign added four PNGs to `public/marketing/` totalling
 * 8.1 MB. Two problems, and the second is the serious one:
 *
 * 1. They ship inside the Worker's asset bundle. Every deploy uploads them
 *    again, and they count against the bundle for a page that has no need to
 *    serve its own photography.
 *
 * 2. `next/image` DOES NOT RESIZE ANYTHING ON THIS DEPLOYMENT. OpenNext's image
 *    handler reads `env.IMAGES`, and wrangler.jsonc binds only `ASSETS` — with
 *    no IMAGES binding it logs "env.IMAGES binding is not defined" and returns
 *    the original bytes untouched. So `<Image fill sizes="100vw">` on a 2 MB
 *    PNG serves 2 MB to a phone on a 3G connection in Kakinada, as the LCP
 *    element, on the one page whose entire purpose is to rank.
 *
 * The fix is to do the resizing at publish time instead of at request time, and
 * to serve from R2 like every other user-facing asset on this platform.
 *
 * WHAT IT PRODUCES. For each source image, a WebP at each width the layout can
 * actually ask for. WebP because it is ~30% smaller than JPEG at the same
 * quality and has had universal browser support for years; AVIF would be
 * smaller still but encodes slowly and the marginal gain over WebP at these
 * dimensions does not pay for the extra format in the srcset.
 *
 * Credentials come from `storage_settings` exactly as scripts/publish-apk.mjs
 * reads them, so there is one place where R2 is configured and no second copy
 * to drift.
 *
 * Usage:
 *   node --env-file=.env.local scripts/publish-marketing-images.mjs
 */

import { createHash, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import sharp from "sharp";

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF || "tbajavepfxxgncnfunvz";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const restUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || `https://${ref}.supabase.co`).replace(/\/+$/, "");
const mode = token ? "management" : serviceKey ? "service-role" : null;

if (!mode) {
  console.error(
    "Need SUPABASE_ACCESS_TOKEN or SUPABASE_SERVICE_ROLE_KEY — e.g.\n" +
      "  node --env-file=.env.local scripts/publish-marketing-images.mjs",
  );
  process.exit(1);
}

/**
 * The widths each image is actually requested at, derived from its `sizes`.
 *
 * Not a generic ladder: generating widths the layout can never ask for is dead
 * weight in the bucket and a longer srcset for the browser to evaluate.
 *
 * The hero is full-bleed (100vw), so it needs to cover a 3x phone through a
 * desktop. The editorial image is 54vw above 1024px and 100vw below it, so it
 * never needs to exceed roughly 1100 CSS pixels.
 */
const SOURCES = [
  { name: "msme-networking-hero", widths: [640, 960, 1280, 1672] },
  { name: "msme-community-network", widths: [640, 960, 1448] },
];

const QUALITY = 74;

async function main() {
  const cfg = await readR2Config();
  if (
    !cfg?.r2_account_id ||
    !cfg.r2_bucket ||
    !cfg.r2_access_key_id ||
    !cfg.r2_secret_access_key ||
    !cfg.r2_public_base_url
  ) {
    console.error("R2 is not fully configured in storage_settings.");
    process.exit(1);
  }

  const base = normalizeBaseUrl(cfg.r2_public_base_url);
  const creds = {
    accountId: String(cfg.r2_account_id),
    accessKeyId: String(cfg.r2_access_key_id),
    secretAccessKey: String(cfg.r2_secret_access_key),
    bucket: String(cfg.r2_bucket),
  };

  let originalBytes = 0;
  let publishedBytes = 0;

  for (const src of SOURCES) {
    const input = readFileSync(`public/marketing/${src.name}.png`);
    originalBytes += input.length;
    console.log(`\n${src.name}.png  (${mb(input.length)})`);

    for (const w of src.widths) {
      const body = await sharp(input)
        .resize({ width: w, withoutEnlargement: true })
        .webp({ quality: QUALITY, effort: 6 })
        .toBuffer();

      const key = `marketing/${src.name}-${w}.webp`;
      await r2Put({ ...creds, key, body, contentType: "image/webp" });
      publishedBytes += body.length;
      console.log(`  → ${key}  ${mb(body.length)}`);
    }
  }

  console.log(
    `\nSource ${mb(originalBytes)} → published ${mb(publishedBytes)} across all widths.`,
  );
  console.log(`Public base: ${base}/marketing/`);
}

function mb(n) {
  return n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(2)} MB` : `${Math.round(n / 1024)} KB`;
}

/* ----------------------------- Supabase ------------------------------ */
async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Management API query failed (HTTP ${res.status}): ${text}`);
  return text ? JSON.parse(text) : [];
}

async function rest(path) {
  const res = await fetch(`${restUrl}/rest/v1/${path}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`PostgREST GET ${path} failed (HTTP ${res.status}): ${text}`);
  return text ? JSON.parse(text) : [];
}

async function readR2Config() {
  const cols = "r2_account_id,r2_bucket,r2_access_key_id,r2_secret_access_key,r2_public_base_url";
  if (mode === "management") {
    const rows = await sql(`select ${cols.replace(/,/g, ", ")} from storage_settings where id = 'default';`);
    return Array.isArray(rows) ? rows[0] : null;
  }
  const rows = await rest(`storage_settings?id=eq.default&select=${cols}`);
  return Array.isArray(rows) ? rows[0] : null;
}

function normalizeBaseUrl(v) {
  let out = String(v ?? "").trim().replace(/\/+$/, "");
  if (!out) return "";
  if (!/^https?:\/\//i.test(out)) out = `https://${out}`;
  return out;
}

/* ------------------------------ R2 SigV4 ------------------------------
   Same signer as scripts/publish-apk.mjs. These payloads are small enough to
   hash, so unlike the APK path they are signed properly rather than sent as
   UNSIGNED-PAYLOAD. */
function hmac(key, str) {
  return createHmac("sha256", key).update(str, "utf8").digest();
}

async function r2Put({ accountId, accessKeyId, secretAccessKey, bucket, key, body, contentType }) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const region = "auto";
  const service = "s3";
  const amzdate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const datestamp = amzdate.slice(0, 8);
  const payloadHash = createHash("sha256").update(body).digest("hex");

  const canonicalUri = "/" + [bucket, ...key.split("/")].map(encodeURIComponent).join("/");
  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzdate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${datestamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzdate,
    scope,
    createHash("sha256").update(canonicalRequest, "utf8").digest("hex"),
  ].join("\n");

  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretAccessKey}`, datestamp), region), service), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");

  const res = await fetch(`https://${host}${canonicalUri}`, {
    method: "PUT",
    headers: {
      "Content-Type": contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzdate,
      /* Immutable: every key carries its width, so a changed image gets a new
         key rather than a stale cache. */
      "Cache-Control": "public, max-age=31536000, immutable",
      Authorization:
        `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    body,
  });

  if (!res.ok) {
    throw new Error(`R2 PUT ${key} failed (HTTP ${res.status}): ${await res.text()}`);
  }
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
