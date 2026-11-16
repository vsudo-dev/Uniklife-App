/**
 * Convert App Icons to WebP and publish them to Cloudflare R2 + bundle locally in mobile/assets/explore.
 *
 * Usage:
 *   node --env-file=frontend/.env.local frontend/scripts/publish-explore-icons.mjs
 */

import { createHash, createHmac } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { fileURLToPath as __toPath } from "node:url";
// Paths below are relative to frontend/ — pin the cwd so this runs from anywhere.
process.chdir(__toPath(new URL("..", import.meta.url)));


const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF || "tbajavepfxxgncnfunvz";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const restUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || `https://${ref}.supabase.co`).replace(/\/+$/, "");
const mode = token ? "management" : serviceKey ? "service-role" : null;

const SOURCE_DIR = "../mobile/App Icons";
const LOCAL_ASSET_DIR = "../mobile/assets/explore";

const ICON_MAPPING = [
  { id: "ai", file: "final_ai.png", out: "ai.webp" },
  { id: "communities", file: "final_clubs.png", out: "communities.webp" },
  { id: "directory", file: "final_directory.png", out: "directory.webp" },
  { id: "events", file: "final_events.png", out: "events.webp" },
  { id: "refer", file: "final_invite.png", out: "refer.webp" },
  { id: "learning", file: "final_learning.png", out: "learning.webp" },
  { id: "leaderboard", file: "final_reputation.png", out: "leaderboard.webp" },
];

async function main() {
  if (!existsSync(LOCAL_ASSET_DIR)) {
    mkdirSync(LOCAL_ASSET_DIR, { recursive: true });
  }

  console.log("Reading R2 credentials...");
  let r2Config = null;
  if (mode) {
    try {
      r2Config = await readR2Config();
    } catch (err) {
      console.warn("Could not read R2 config:", err.message);
    }
  }

  const results = {};

  for (const item of ICON_MAPPING) {
    const srcPath = join(SOURCE_DIR, item.file);
    if (!existsSync(srcPath)) {
      console.warn(`Source icon missing: ${srcPath}`);
      continue;
    }

    const raw = readFileSync(srcPath);
    console.log(`Processing ${item.file} -> ${item.out}...`);

    // Convert to high-quality crisp WebP (size 256x256 with alpha)
    const webpBuffer = await sharp(raw)
      .resize({ width: 256, height: 256, fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 90, alphaQuality: 95, effort: 6 })
      .toBuffer();

    // Write to local asset directory for zero-latency bundling
    const localPath = join(LOCAL_ASSET_DIR, item.out);
    writeFileSync(localPath, webpBuffer);
    console.log(`  Saved local asset: ${localPath} (${(webpBuffer.length / 1024).toFixed(1)} KB)`);

    // Upload to R2 if configured
    if (r2Config?.r2_account_id && r2Config?.r2_bucket) {
      const key = `app/explore/${item.out}`;
      try {
        await r2Put({
          accountId: r2Config.r2_account_id,
          accessKeyId: r2Config.r2_access_key_id,
          secretAccessKey: r2Config.r2_secret_access_key,
          bucket: r2Config.r2_bucket,
          key,
          body: webpBuffer,
          contentType: "image/webp",
        });
        const baseUrl = normalizeBaseUrl(r2Config.r2_public_base_url) || `https://${r2Config.r2_bucket}.r2.dev`;
        const publicUrl = `${baseUrl}/${key}`;
        results[item.id] = publicUrl;
        console.log(`  Uploaded to R2: ${publicUrl}`);
      } catch (err) {
        console.error(`  Failed R2 upload for ${key}:`, err.message);
      }
    }
  }

  console.log("\nAll explore icons converted and processed successfully!");
}

/* ----------------------------- Supabase & R2 ------------------------------ */
async function sql(query) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Management API query failed: ${text}`);
  return text ? JSON.parse(text) : [];
}

async function rest(path) {
  const res = await fetch(`${restUrl}/rest/v1/${path}`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`PostgREST failed: ${text}`);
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

  const canonicalRequest = ["PUT", canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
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
