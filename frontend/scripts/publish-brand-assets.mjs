/**
 * Upload the brand assets to R2 and point `system_settings.branding` at them.
 *
 *   node --env-file=frontend/.env.local frontend/scripts/publish-brand-assets.mjs
 *   SUPABASE_ACCESS_TOKEN=... node frontend/scripts/publish-brand-assets.mjs
 *
 * WHAT GOES TO R2 AND WHAT DOES NOT
 *
 * R2 holds the brand the platform renders at RUNTIME: the mark in the header,
 * the wordmarks, and the Open Graph card crawlers fetch. Those are read through
 * `system_settings.branding`, so replacing the artwork later is an upload and a
 * settings write — no deploy, no app release.
 *
 * R2 cannot hold the app icon, the adaptive icon, the splash image or the web
 * favicon. A launcher icon is compiled into the binary: Android reads it from
 * `res/mipmap-*` at install time and iOS from the asset catalog. Neither can
 * fetch one, and an icon that depended on a network request would be missing on
 * a phone that is offline at first launch. Those stay in the repo and ship with
 * the build. `scripts/build-brand-assets.mjs` writes both sets from the same
 * three source files, so they cannot drift apart.
 *
 * Credentials come from `storage_settings` exactly as `publish-apk.mjs` reads
 * them — nothing is hardcoded here either.
 */

import { readFileSync } from "node:fs";
import crypto from "node:crypto";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const REF = process.env.SUPABASE_PROJECT_REF || "tbajavepfxxgncnfunvz";
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;

/* Files to publish: local path -> R2 key. Content-addressed by version so a
   replaced logo is never served from a stale CDN cache. */
const VERSION = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const ASSETS = [
  ["public/brand/uniklife-mark-transparent.png", `brand/${VERSION}/uniklife-mark.png`],
  ["public/brand/uniklife-wordmark-light.png", `brand/${VERSION}/uniklife-wordmark-light.png`],
  ["public/brand/uniklife-wordmark-dark.png", `brand/${VERSION}/uniklife-wordmark-dark.png`],
  ["public/og-default.png", `brand/${VERSION}/og-default.png`],
  ["../mobile/store/play-icon-512.png", `brand/${VERSION}/play-icon-512.png`],
  ["../mobile/store/play-feature-1024x500.png", `brand/${VERSION}/play-feature-1024x500.png`],
  ["../mobile/store/appstore-icon-1024.png", `brand/${VERSION}/appstore-icon-1024.png`],
];

async function sql(query) {
  if (!TOKEN) throw new Error("SUPABASE_ACCESS_TOKEN not set");
  const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await r.text();
  if (!r.ok) throw new Error(text);
  return JSON.parse(text);
}

async function readR2Config() {
  const rows = await sql(
    "select r2_account_id, r2_bucket, r2_access_key_id, r2_secret_access_key, r2_public_base_url" +
      " from storage_settings where id = 'default';",
  );
  const c = rows[0];
  if (!c?.r2_account_id) throw new Error("No R2 config in storage_settings");
  return {
    accountId: c.r2_account_id,
    bucket: c.r2_bucket,
    accessKeyId: c.r2_access_key_id,
    secretAccessKey: c.r2_secret_access_key,
    baseUrl: String(c.r2_public_base_url || "").replace(/\/$/, ""),
  };
}

const hmac = (key, str) => crypto.createHmac("sha256", key).update(str, "utf8").digest();
const sha256hex = (b) => crypto.createHash("sha256").update(b).digest("hex");

/** S3 SigV4 PUT, the same shape publish-apk.mjs uses. */
async function r2Put({ accountId, accessKeyId, secretAccessKey, bucket, key, body, contentType }) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256hex(body);
  const canonicalUri = "/" + [bucket, ...key.split("/")].map(encodeURIComponent).join("/");

  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = "content-type;host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "PUT",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const toSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256hex(Buffer.from(canonicalRequest, "utf8")),
  ].join("\n");

  let k = hmac(`AWS4${secretAccessKey}`, dateStamp);
  k = hmac(k, "auto");
  k = hmac(k, "s3");
  k = hmac(k, "aws4_request");
  const signature = crypto.createHmac("sha256", k).update(toSign, "utf8").digest("hex");

  const r = await fetch(`https://${host}${canonicalUri}`, {
    method: "PUT",
    headers: {
      Authorization:
        `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`,
      "content-type": contentType,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      // A year, immutable: the key carries the version, so the bytes at a key
      // never change and a long cache is safe.
      "cache-control": "public, max-age=31536000, immutable",
    },
    body,
  });
  if (!r.ok) throw new Error(`R2 PUT ${key} failed: ${r.status} ${await r.text()}`);
}

const cfg = await readR2Config();
console.log(`R2 bucket ${cfg.bucket}, public base ${cfg.baseUrl}`);

const urls = {};
for (const [local, key] of ASSETS) {
  const body = readFileSync(path.join(ROOT, local));
  await r2Put({ ...cfg, key, body, contentType: "image/png" });
  urls[local] = `${cfg.baseUrl}/${key}`;
  console.log(`  uploaded ${local}  ->  ${urls[local]}  (${(body.length / 1024).toFixed(0)}KB)`);
}

/* The two the platform reads at runtime. `branding` is {logoUrl, wordmarkUrl}
   — see src/lib/branding.ts, which is public-readable and cached per session. */
const branding = {
  logoUrl: urls["public/brand/uniklife-mark-transparent.png"],
  wordmarkUrl: urls["public/brand/uniklife-wordmark-light.png"],
};
await sql(
  `insert into system_settings (key, value) values ('branding', '${JSON.stringify(branding)}'::jsonb)
     on conflict (key) do update set value = excluded.value;`,
);
console.log("\nsystem_settings.branding updated:");
console.log(JSON.stringify(branding, null, 2));
