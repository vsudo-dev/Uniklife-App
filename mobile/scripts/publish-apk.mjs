/* Publish a release APK to Cloudflare R2 and update the in-app update manifest.
 *
 *   node mobile/scripts/publish-apk.mjs <apk> <versionName> <versionCode> [--notes "..."] [--mandatory]
 *
 * THE RELEASE CONVENTION (set 2026-09-22, and it is the default here)
 *
 * A release is ONE command and it does all three things:
 *   1. uploads the new APK to R2,
 *   2. removes the previous APK from R2 — one advertised build, no orphans
 *      accumulating at ~155 MB each, and
 *   3. publishes system_settings.app_update so devices are actually offered it.
 *
 * Uploading without publishing is not a release: R2 is storage, the manifest
 * is what the app reads. An APK sitting on R2 with a stale manifest reaches
 * nobody, and "Check for updates" correctly reports the device is current.
 * That confusion cost a full afternoon once; do not reintroduce it by reaching
 * for --no-manifest out of caution.
 *
 * --no-manifest exists ONLY for a build meant to be tested by hand before
 * anyone is told about it. It skips the prune as well as the publish, because
 * pruning while the live manifest still points at an older APK would 404 every
 * device mid-update. If you are not deliberately withholding a release, do not
 * pass it.
 *
 * Example:
 *   node mobile/scripts/publish-apk.mjs \
 *     mobile/android/app/build/outputs/apk/release/app-release.apk 1.1.0 2 \
 *     --notes "• Directory map + For You\n• In-app updates"
 *
 * Authenticates with SUPABASE_ACCESS_TOKEN (Management API PAT, as
 * scripts/apply-sql.mjs does) or, failing that, SUPABASE_SERVICE_ROLE_KEY over
 * PostgREST — so a release can be cut without `supabase login` on the machine:
 *
 *   node --env-file=frontend/.env.local mobile/scripts/publish-apk.mjs <apk> <name> <code>
 *
 * R2 credentials are read from `storage_settings` — nothing is hardcoded. The APK is PUT directly to R2
 * (S3 SigV4, UNSIGNED-PAYLOAD) so its full size never passes through an Edge
 * Function, then `system_settings.app_update` is upserted with the new manifest.
 */

import { readFileSync, statSync } from "node:fs";
import crypto from "node:crypto";

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF || "tbajavepfxxgncnfunvz";

/*
 * Two ways in, because the Management API was never the requirement.
 *
 * This script does exactly two database things: read one row from
 * storage_settings, and upsert one row into system_settings. The service role
 * can do both over PostgREST — the Management API was only ever a convenient
 * way to run raw SQL. Requiring a Management PAT meant the release could only
 * be cut on a machine where someone had run `supabase login`, which is a worse
 * constraint than the job needs.
 *
 * Preference order is deliberate: a Management PAT is scoped to a human and is
 * the better audit trail, so it wins when present. The service role key is the
 * fallback, and it is already in .env.local for exactly this class of work:
 *
 *   node --env-file=frontend/.env.local mobile/scripts/publish-apk.mjs <apk> <name> <code>
 */
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const restUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || `https://${ref}.supabase.co`).replace(/\/+$/, "");
const mode = token ? "management" : serviceKey ? "service-role" : null;
if (!mode) {
  console.error(
    "No credentials. Set SUPABASE_ACCESS_TOKEN (Management API PAT), or\n" +
      "SUPABASE_SERVICE_ROLE_KEY — e.g. node --env-file=frontend/.env.local mobile/scripts/publish-apk.mjs …",
  );
  process.exit(1);
}

/* ------------------------------ args ------------------------------ */
const argv = process.argv.slice(2);
const positional = [];
let notes = "";
let mandatory = false;
/* Upload the binary and stop there — no manifest, no pruning.
   For a build you want on R2 to install and test yourself without telling
   every device on the old version that an update is waiting. */
let noManifest = false;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "--notes") notes = argv[++i] ?? "";
  else if (argv[i] === "--mandatory") mandatory = true;
  else if (argv[i] === "--no-manifest") noManifest = true;
  else positional.push(argv[i]);
}
const [apkPath, versionName, versionCodeRaw] = positional;
const versionCode = Number(versionCodeRaw);
if (!apkPath || !versionName || !Number.isInteger(versionCode) || versionCode <= 0) {
  console.error("Usage: node mobile/scripts/publish-apk.mjs <apk> <versionName> <versionCode> [--notes \"...\"] [--mandatory] [--no-manifest]");
  process.exit(1);
}
// Un-escape a literal "\n" typed on the command line into real newlines.
notes = notes.replace(/\\n/g, "\n");

/* ------------------- the manifest must match the binary ------------------- */

/*
 * The in-app updater compares the manifest's versionCode against
 * Application.nativeBuildVersion — the code compiled into the APK. If the two ever
 * disagree the release fails in one of two silent ways:
 *
 *   manifest < installed   nobody is offered the update
 *   manifest > apk         the prompt never clears, because the installed app can
 *                          never report the number the manifest is advertising
 *
 * Both have happened here. app.json sat at versionCode 50 for six releases while
 * manifests went out as 76 and 77, so every device that installed those builds kept
 * being told to update to the build it already had. Then a release was published as 51
 * against an installed base at 77 and reached nobody.
 *
 * versionCode is passed as an argument, so nothing stops it drifting from the binary
 * again — except this check. Gradle writes the real value into output-metadata.json
 * beside the APK, which is authoritative in a way app.json is not.
 */
const metaPath = apkPath.replace(/[^\\/]+$/, "output-metadata.json");
try {
  const meta = JSON.parse(readFileSync(metaPath, "utf8"));
  const builtCode = meta?.elements?.[0]?.versionCode;
  const builtName = meta?.elements?.[0]?.versionName;
  if (Number.isInteger(builtCode) && builtCode !== versionCode) {
    console.error(
      `Refusing to publish: this APK was built as versionCode ${builtCode}, but the ` +
        `manifest would advertise ${versionCode}.\n` +
        `Set "versionCode": ${versionCode} in mobile/app.json, run prebuild, and rebuild — ` +
        `or publish ${builtCode} instead.`,
    );
    process.exit(1);
  }
  if (builtName && builtName !== versionName) {
    console.error(
      `Refusing to publish: this APK was built as ${builtName}, not ${versionName}.`,
    );
    process.exit(1);
  }
} catch (err) {
  if (err?.code === "ENOENT") {
    console.warn(`! no output-metadata.json beside the APK — cannot confirm it was built as ${versionCode}`);
  } else {
    throw err;
  }
}

/* --------------------------- Management API --------------------------- */
const endpoint = `https://api.supabase.com/v1/projects/${ref}/database/query`;
async function sql(query) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) {
    let msg = text;
    try {
      msg = JSON.parse(text).message ?? text;
    } catch {
      /* keep raw */
    }
    throw new Error(`SQL failed (HTTP ${res.status}): ${msg}`);
  }
  return text ? JSON.parse(text) : [];
}

/* ------------------------------ PostgREST ------------------------------
   The service-role path. Same two operations, expressed as table calls
   instead of raw SQL — which also removes the hand-rolled quote escaping the
   manifest upsert needed, since the JSON goes in the body rather than being
   interpolated into a statement.
--------------------------------------------------------------------- */
async function rest(path, init = {}) {
  const res = await fetch(`${restUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`PostgREST ${init.method ?? "GET"} ${path} failed (HTTP ${res.status}): ${text}`);
  return text ? JSON.parse(text) : [];
}

/** R2 credentials, by whichever route this run is authenticated for. */
async function readR2Config() {
  const cols = "r2_account_id,r2_bucket,r2_access_key_id,r2_secret_access_key,r2_public_base_url";
  if (mode === "management") {
    const rows = await sql(`select ${cols.replace(/,/g, ", ")} from storage_settings where id = 'default';`);
    return Array.isArray(rows) ? rows[0] : null;
  }
  const rows = await rest(`storage_settings?id=eq.default&select=${cols}`);
  return Array.isArray(rows) ? rows[0] : null;
}

/** Publish the manifest devices poll for. */
async function writeManifest(manifest) {
  if (mode === "management") {
    const json = JSON.stringify(manifest).replace(/'/g, "''"); // SQL-escape single quotes
    await sql(
      `insert into system_settings (key, value) values ('app_update', '${json}'::jsonb)
       on conflict (key) do update set value = excluded.value;`,
    );
    return;
  }
  await rest("system_settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({ key: "app_update", value: manifest }),
  });
}

function normalizeBaseUrl(v) {
  let out = String(v ?? "").trim().replace(/\/+$/, "");
  if (!out) return "";
  if (!/^https?:\/\//i.test(out)) out = `https://${out}`;
  return out;
}

/* ------------------------------ R2 SigV4 ------------------------------ */
function hmac(key, str) {
  return crypto.createHmac("sha256", key).update(str, "utf8").digest();
}
function sha256hex(str) {
  return crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

/**
 * Sign and send one R2 request.
 *
 * Extracted from r2Put so list and delete share exactly the same SigV4 code. Two
 * hand-written signers in one file is how you end up with a PUT that works and a
 * DELETE that returns 403 for reasons nobody can see.
 *
 * Payloads are UNSIGNED-PAYLOAD: the APK is 120+ MB and hashing it to sign would
 * read the whole file into memory for no security gain over TLS.
 */
async function r2Send({
  method,
  accountId,
  accessKeyId,
  secretAccessKey,
  bucket,
  key = '',
  query = '',
  body,
  contentType,
}) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const region = 'auto';
  const service = 's3';
  const amzdate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const datestamp = amzdate.slice(0, 8);
  const payloadHash = 'UNSIGNED-PAYLOAD';

  const parts = key ? [bucket, ...key.split('/')] : [bucket];
  const canonicalUri = '/' + parts.map(encodeURIComponent).join('/');
  const canonicalHeaders =
    `host:${host}\n` + `x-amz-content-sha256:${payloadHash}\n` + `x-amz-date:${amzdate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = [
    method,
    canonicalUri,
    query,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${datestamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzdate, scope, sha256hex(canonicalRequest)].join('\n');
  let signingKey = hmac(`AWS4${secretAccessKey}`, datestamp);
  signingKey = hmac(signingKey, region);
  signingKey = hmac(signingKey, service);
  signingKey = hmac(signingKey, 'aws4_request');
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  const headers = {
    Authorization:
      `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzdate,
  };
  if (contentType) headers['content-type'] = contentType;
  if (body) headers['content-length'] = String(body.length);

  const url = `https://${host}${canonicalUri}${query ? `?${query}` : ''}`;
  const res = await fetch(url, { method, headers, body });
  if (!res.ok) throw new Error(`R2 ${method} ${res.status}: ${await res.text()}`);
  return res;
}

/** Every object key under a prefix. */
async function r2List(cfg, prefix) {
  // list-type must come first: the canonical query string has to be sorted by key
  // or the signature will not match what R2 computes.
  const query = `list-type=2&prefix=${encodeURIComponent(prefix)}`;
  const res = await r2Send({ ...cfg, method: 'GET', key: '', query });
  const xml = await res.text();
  return [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1]);
}

async function r2Delete(cfg, key) {
  await r2Send({ ...cfg, method: 'DELETE', key });
}
async function r2Put({ accountId, accessKeyId, secretAccessKey, bucket, key, body, contentType }) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const region = "auto";
  const service = "s3";
  const amzdate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, ""); // YYYYMMDDTHHMMSSZ
  const datestamp = amzdate.slice(0, 8);
  const payloadHash = "UNSIGNED-PAYLOAD"; // avoids hashing a 100+ MB file

  const canonicalUri = "/" + [bucket, ...key.split("/")].map(encodeURIComponent).join("/");
  const canonicalHeaders =
    `host:${host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzdate}\n`;
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "PUT",
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${datestamp}/${region}/${service}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzdate, scope, sha256hex(canonicalRequest)].join("\n");

  let signingKey = hmac(`AWS4${secretAccessKey}`, datestamp);
  signingKey = hmac(signingKey, region);
  signingKey = hmac(signingKey, service);
  signingKey = hmac(signingKey, "aws4_request");
  const signature = crypto.createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`https://${host}${canonicalUri}`, {
    method: "PUT",
    headers: {
      Authorization: authorization,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzdate,
      "content-type": contentType,
      "content-length": String(body.length),
    },
    body,
  });
  if (!res.ok) throw new Error(`R2 PUT ${res.status}: ${await res.text()}`);
}

/* ------------------------------- run ------------------------------- */
(async () => {
  const size = statSync(apkPath).size;
  const sizeMb = Math.round(size / (1024 * 1024));
  console.log(`APK: ${apkPath} (${sizeMb} MB) → v${versionName} (${versionCode})`);

  // 1) R2 config from storage_settings (service-role table).
  console.log(`auth: ${mode}`);
  const cfg = await readR2Config();
  if (!cfg || !cfg.r2_account_id || !cfg.r2_bucket || !cfg.r2_access_key_id || !cfg.r2_secret_access_key || !cfg.r2_public_base_url) {
    console.error("R2 is not fully configured in storage_settings (need account id, bucket, keys, public base URL).");
    process.exit(2);
  }

  // 2) Upload the APK to R2.
  const key = `app/android/unikbiz-${versionName}-${versionCode}.apk`;
  const body = readFileSync(apkPath);
  console.log(`Uploading to r2://${cfg.r2_bucket}/${key} …`);
  // One credential object, shared by upload / list / delete so they cannot drift.
  const r2cfg = {
    accountId: String(cfg.r2_account_id),
    accessKeyId: String(cfg.r2_access_key_id),
    secretAccessKey: String(cfg.r2_secret_access_key),
    bucket: String(cfg.r2_bucket),
  };
  /**
   * Retry the upload.
   *
   * A single-shot PUT of ~122 MB failed with a bare "fetch failed" on two of three
   * publishes — a connection dropped mid-transfer, not a rejection. Re-running the
   * whole script by hand was the workaround; three attempts with backoff is the fix.
   *
   * Safe to retry: the key is deterministic, so an attempt overwrites whatever the
   * failed one left rather than creating a second object. And because the prune and
   * the manifest update both come AFTER this, a failure here leaves the previous
   * release live and the manifest pointing at it — which is what happened both times,
   * confirmed by listing the bucket.
   */
  for (let attempt = 1; ; attempt += 1) {
    try {
      await r2Put({
        ...r2cfg,
        key,
        body,
        contentType: "application/vnd.android.package-archive",
      });
      break;
    } catch (e) {
      if (attempt >= 3) {
        console.error("Upload failed after 3 attempts — nothing was changed:");
        console.error("  the previous APK and the manifest are both still live.");
        throw e;
      }
      const waitMs = attempt * 4000;
      console.warn(`  attempt ${attempt} failed (${e.message}); retrying in ${waitMs / 1000}s…`);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  /**
   * Keep exactly one APK in the bucket.
   *
   * The key is versioned (unikbiz-<name>-<code>.apk), so every publish used to add a
   * file and none were ever removed — the bucket accumulated a 120 MB object per
   * release, all of them unreachable once the manifest moved on.
   *
   * Pruned AFTER the upload succeeds, never before: deleting first would leave users
   * on the old manifest with no file to download if the upload then failed.
   *
   * The filename stays versioned rather than a fixed 'latest.apk' so the CDN cannot
   * serve a stale binary from a warm cache under a reused URL.
   */
  const APK_PREFIX = 'app/android/';
  if (noManifest) {
    console.log('Skipping prune: the live manifest still points at an older APK.');
  } else try {
    const existing = await r2List(r2cfg, APK_PREFIX);
    const stale = existing.filter((k) => k !== key && k.toLowerCase().endsWith('.apk'));
    if (stale.length === 0) {
      console.log('No previous APK to remove.');
    } else {
      for (const old of stale) {
        await r2Delete(r2cfg, old);
        console.log(`Removed r2://${cfg.r2_bucket}/${old}`);
      }
    }
  } catch (e) {
    // Never fail the publish over cleanup: the new APK is already live and the
    // manifest still needs updating. Leftovers cost storage, a half-publish costs
    // users their update.
    console.warn(`Could not prune old APKs: ${e.message}`);
  }
  const publicUrl = `${normalizeBaseUrl(cfg.r2_public_base_url)}/${key}`;
  console.log(`Uploaded → ${publicUrl}`);

  // 3) Publish the manifest (upsert system_settings.app_update).
  const manifest = {
    enabled: true,
    android: { versionCode, versionName, url: publicUrl, notes, mandatory, sizeMb },
  };
  if (noManifest) {
    console.log('');
    console.log('--no-manifest: system_settings.app_update NOT touched.');
    console.log('Nothing is offered to any device. To release this build later:');
    console.log(`  node --env-file=frontend/.env.local mobile/scripts/publish-apk.mjs <apk> ${versionName} ${versionCode}`);
    return;
  }

  await writeManifest(manifest);

  console.log(`Published app_update manifest. Devices below versionCode ${versionCode} will now see the update.`);
})().catch((e) => {
  console.error(e.message || e);
  process.exit(3);
});
