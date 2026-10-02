#!/usr/bin/env node
/* upload-to-r2.mjs — push what transcode.sh produced to the PRIVATE R2 buckets.
 *
 *   node upload-to-r2.mjs <out_root> [--video <lesson-id>] [--raw <source.mp4>]
 *                         [--skip-existing] [--dry-run] [--concurrency 8]
 *
 *   <out_root>/hls/<id>/**   →  HLS bucket   (unikbiz-lms-hls)   key = <id>/...
 *   <out_root>/keys/<id>.key →  KEY bucket   (unikbiz-lms-keys)   key = <id>.key
 *   --raw <file>             →  RAW bucket   (unikbiz-lms-raw)    key = <id>/<file name>
 *                              (7-day lifecycle — see setup-r2.mjs — so originals
 *                               are a staging area, not a second library)
 *
 * Without --video every video under <out_root> is uploaded.
 * The key bucket and HLS bucket are separate on purpose: the AES key must never
 * be reachable by the same credential or path as the segments.
 *
 * Env (an R2 API token with Object Read & Write on the three buckets):
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 *   optional: R2_BUCKET_HLS, R2_BUCKET_KEYS, R2_BUCKET_RAW
 */

import { createReadStream } from "node:fs";
import { readdir, stat, readFile } from "node:fs/promises";
import { basename, join, relative, sep } from "node:path";
import { HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { Upload } from "@aws-sdk/lib-storage";

const args = process.argv.slice(2);
const flag = (n) => args.includes(`--${n}`);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : d;
};
const outRoot = args.find((a, i) => !a.startsWith("--") && !["--video", "--raw", "--concurrency"].includes(args[i - 1] ?? ""));
if (!outRoot) {
  console.error("usage: node upload-to-r2.mjs <out_root> [--video <id>] [--raw <file>] [--skip-existing] [--dry-run]");
  process.exit(1);
}

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
const B = {
  hls: process.env.R2_BUCKET_HLS || "unikbiz-lms-hls",
  keys: process.env.R2_BUCKET_KEYS || "unikbiz-lms-keys",
  raw: process.env.R2_BUCKET_RAW || "unikbiz-lms-raw",
};
const dry = flag("dry-run");
if (!dry && !(R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY)) {
  console.error("Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY (or use --dry-run).");
  process.exit(1);
}

const s3 = dry
  ? null
  : new S3Client({
      region: "auto",
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    });

const TYPES = { ".m3u8": "application/vnd.apple.mpegurl", ".ts": "video/mp2t", ".key": "application/octet-stream", ".mp4": "video/mp4" };
const typeOf = (k) => TYPES[k.slice(k.lastIndexOf(".")).toLowerCase()] || "application/octet-stream";

/** Playlists must be revalidated; segments never change once written. */
function cacheControl(key) {
  if (key.endsWith(".m3u8")) return "no-cache";
  if (key.endsWith(".ts")) return "public, max-age=31536000, immutable";
  return "private, no-store"; // keys
}

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else yield p;
  }
}

async function exists(bucket, key, size) {
  try {
    const h = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return h.ContentLength === size;
  } catch {
    return false;
  }
}

let done = 0, skipped = 0, bytes = 0;
async function put(bucket, key, file) {
  const { size } = await stat(file);
  if (dry) {
    console.log(`  [dry] ${bucket}/${key}  ${size}B  ${cacheControl(key)}`);
    done++;
    return;
  }
  if (flag("skip-existing") && (await exists(bucket, key, size))) {
    skipped++;
    return;
  }
  const common = { Bucket: bucket, Key: key, ContentType: typeOf(key), CacheControl: cacheControl(key) };
  if (size > 50 * 1024 * 1024) {
    await new Upload({ client: s3, params: { ...common, Body: createReadStream(file) }, queueSize: 4, partSize: 16 * 1024 * 1024 }).done();
  } else {
    await s3.send(new PutObjectCommand({ ...common, Body: await readFile(file) }));
  }
  done++;
  bytes += size;
  if (done % 25 === 0) console.log(`  …${done} files`);
}

/** Bounded-concurrency pool: a lesson is hundreds of small segments. */
async function pool(jobs, n) {
  const it = jobs[Symbol.iterator]();
  await Promise.all(
    Array.from({ length: n }, async () => {
      for (let j = it.next(); !j.done; j = it.next()) await j.value();
    }),
  );
}

const only = opt("video");
const conc = Math.max(1, Number(opt("concurrency", "8")) || 8);
const jobs = [];

const hlsRoot = join(outRoot, "hls");
const keysRoot = join(outRoot, "keys");
const ids = only ? [only] : (await readdir(hlsRoot).catch(() => [])).filter((n) => !n.startsWith("."));
if (!ids.length) {
  console.error(`No videos found under ${hlsRoot}`);
  process.exit(1);
}

for (const id of ids) {
  const dir = join(hlsRoot, id);
  if (!(await stat(dir).catch(() => null))) {
    console.error(`No HLS folder for "${id}" at ${dir}`);
    process.exit(1);
  }
  const keyFile = join(keysRoot, `${id}.key`);
  if (!(await stat(keyFile).catch(() => null))) {
    // Without the key the lesson uploads but can never play — fail loudly now.
    console.error(`Missing key ${keyFile}. Upload the HLS and its key together.`);
    process.exit(1);
  }
  for await (const f of walk(dir)) {
    const key = `${id}/${relative(dir, f).split(sep).join("/")}`;
    if (/\.key$|\.keyinfo$/i.test(key)) continue; // belt and braces: a key never goes to the HLS bucket
    jobs.push(() => put(B.hls, key, f));
  }
  jobs.push(() => put(B.keys, `${id}.key`, keyFile));
}

const rawFile = opt("raw");
if (rawFile) {
  const id = only ?? ids[0];
  jobs.push(() => put(B.raw, `${id}/${basename(rawFile)}`, rawFile));
}

console.log(`${dry ? "Dry run: " : ""}${jobs.length} files → ${B.hls} / ${B.keys}${rawFile ? ` / ${B.raw}` : ""}`);
await pool(jobs, conc);
console.log(`✔ ${done} uploaded${skipped ? `, ${skipped} already there` : ""}${bytes ? `, ${(bytes / 1048576).toFixed(1)} MB` : ""}`);
