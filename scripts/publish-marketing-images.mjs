/**
 * Publish the landing page's photography and illustrations to R2,
 * content-addressed.
 *
 * WHY THIS EXISTS. The landing redesign added four PNGs to `public/marketing/`
 * totalling 8.1 MB and served them through `next/image`. That looks like
 * optimisation and on this deployment it is not: OpenNext's image handler
 * resizes only when `env.IMAGES` is bound, and wrangler.jsonc binds `ASSETS`
 * and nothing else. With no IMAGES binding it logs a warning and streams the
 * ORIGINAL bytes back. So a 2 MB PNG went to a phone as the LCP element, on
 * the one page whose entire purpose is to rank.
 *
 * The resizing therefore happens here, at publish time, instead of never.
 *
 * ── Reproducibility ────────────────────────────────────────────────────────
 * Sources live in `assets/marketing-sources/`, NOT in `public/`. That is the
 * whole trick: anything under `public/` is copied into the Worker's asset
 * bundle and shipped to every visitor, and anything outside it is not. So the
 * originals stay in version control — where a build step's inputs belong — and
 * still never reach the edge. An earlier version of this script read from
 * `public/marketing/` and then that directory was deleted, which left the
 * script unrunnable and the published objects unreproducible. Sources must be
 * committed or this file is decoration.
 *
 * ── Cache safety ───────────────────────────────────────────────────────────
 * Every object is uploaded `immutable` with a one-year max-age, which is only
 * safe if a changed image cannot reuse a key. So keys carry a hash OF THE
 * ENCODED BYTES: `msme-networking-hero-640.a1b2c3d4.webp`.
 *
 * A previous version keyed on width alone and claimed in a comment that this
 * was sufficient because "a changed image gets a new key". It is not: width is
 * not content. Replacing the photograph and re-running would have written new
 * bytes to the same key, and every browser and CDN edge holding the old copy
 * would have kept serving it for a year with no way to purge short of renaming
 * by hand.
 *
 * Because the hash comes from the output, re-running with unchanged sources
 * produces identical keys — the upload is idempotent and the manifest does not
 * churn.
 *
 * ── No drift between code and bucket ───────────────────────────────────────
 * The script writes `src/components/marketing/photo-manifest.ts` and the
 * components import it. Nothing hand-writes a URL, so a srcset entry cannot
 * point at an object that was never uploaded — which would 404 at exactly one
 * viewport width and be close to undebuggable from a bug report.
 *
 * Credentials come from `storage_settings`, exactly as scripts/publish-apk.mjs
 * reads them, so R2 is configured in one place.
 *
 * Usage:
 *   node --env-file=.env.local scripts/publish-marketing-images.mjs
 */

import { createHash, createHmac } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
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

const SOURCE_DIR = "assets/marketing-sources";
const MANIFEST_PATH = "src/components/marketing/photo-manifest.ts";

/**
 * The widths each image is actually requested at, derived from its `sizes`.
 *
 * Not a generic ladder: generating widths the layout can never ask for is dead
 * weight in the bucket and a longer srcset for the browser to evaluate. The
 * hero is full-bleed, so it covers a 3x phone through a desktop; the editorial
 * image is 54vw above 1024px, so it never needs much past 1100 CSS pixels.
 */
const SOURCES = [
  { name: "msme-networking-hero", widths: [640, 960, 1280, 1672] },
  { name: "msme-community-network", widths: [640, 960, 1448] },
  // Transparent hero ornaments. The largest rendered size is about 190 CSS
  // pixels, so 384px covers a 2x display without shipping the 1254px source.
  { name: "hero-storefront", widths: [192, 288, 384], quality: 82 },
  { name: "hero-network", widths: [192, 288, 384], quality: 82 },
  { name: "hero-growth", widths: [192, 288, 384], quality: 82 },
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

  const manifest = {};
  let originalBytes = 0;
  let publishedBytes = 0;

  for (const src of SOURCES) {
    const path = `${SOURCE_DIR}/${src.name}.png`;
    let input;
    try {
      input = readFileSync(path);
    } catch {
      console.error(
        `Missing source: ${path}\n` +
          "Sources are committed under assets/marketing-sources/ so this script stays runnable.",
      );
      process.exit(1);
    }
    const meta = await sharp(input).metadata();
    originalBytes += input.length;
    console.log(`\n${src.name}.png  ${meta.width}x${meta.height}  (${mb(input.length)})`);

    const entries = [];
    for (const w of src.widths) {
      const body = await sharp(input)
        .resize({ width: w, withoutEnlargement: true })
        .webp({ quality: src.quality ?? QUALITY, effort: 6 })
        .toBuffer();

      /* Hash the ENCODED OUTPUT, not the source. Two different sources that
         happen to encode identically should share a key, and one source
         re-encoded at a different quality should not. */
      const hash = createHash("sha256").update(body).digest("hex").slice(0, 8);
      const key = `marketing/${src.name}-${w}.${hash}.webp`;

      await r2Put({ ...creds, key, body, contentType: "image/webp" });
      publishedBytes += body.length;
      entries.push({ w, url: `${base}/${key}` });
      console.log(`  → ${key}  ${mb(body.length)}`);
    }

    manifest[src.name] = {
      width: meta.width,
      height: meta.height,
      sources: entries,
    };
  }

  writeManifest(manifest);
  console.log(`\nSource ${mb(originalBytes)} → published ${mb(publishedBytes)} across all widths.`);
  console.log(`Wrote ${MANIFEST_PATH}`);
}

/** Emit the typed manifest the components import. */
function writeManifest(manifest) {
  const body = Object.entries(manifest)
    .map(([name, m]) => {
      const srcset = m.sources.map((s) => `${s.url} ${s.w}w`).join(", ");
      const largest = m.sources[m.sources.length - 1].url;
      return (
        `  "${name}": {\n` +
        `    width: ${m.width},\n` +
        `    height: ${m.height},\n` +
        `    src: "${largest}",\n` +
        `    srcSet:\n      "${srcset}",\n` +
        `  },`
      );
    })
    .join("\n");

  const out = `/**
 * GENERATED — do not edit by hand.
 *
 * Written by scripts/publish-marketing-images.mjs. Regenerate with:
 *   node --env-file=.env.local scripts/publish-marketing-images.mjs
 *
 * URLs are content-addressed: the hash is of the encoded WebP, so replacing a
 * photograph produces new URLs and the year-long immutable cache on the old
 * ones can never serve stale bytes. Hand-editing this file would break that
 * guarantee — and point a srcset entry at an object nobody uploaded.
 */

export type MarketingPhoto = {
  width: number;
  height: number;
  src: string;
  srcSet: string;
};

export const MARKETING_PHOTOS = {
${body}
} satisfies Record<string, MarketingPhoto>;
`;
  writeFileSync(MANIFEST_PATH, out);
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
      /* Safe only because the key is content-addressed. See the header note. */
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
