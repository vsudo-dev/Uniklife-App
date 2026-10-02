#!/usr/bin/env node
/* setup-r2.mjs — create the three PRIVATE buckets for secure lesson video and
 * give the raw bucket a 7-day expiry. Safe to re-run.
 *
 *   node setup-r2.mjs            create what is missing, set lifecycle
 *   node setup-r2.mjs --check    only report, change nothing
 *
 * This does NOT (and cannot) touch the r2.dev public URL or custom domains —
 * those are dashboard settings. Leave "Public access" OFF on all three buckets;
 * see docs/secure-lesson-video.md.
 *
 * Env: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY
 *      (token needs Admin Read & Write to create buckets / set lifecycle)
 */

import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutBucketLifecycleConfigurationCommand,
  S3Client,
} from "@aws-sdk/client-s3";

const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
if (!(R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY)) {
  console.error("Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY.");
  process.exit(1);
}
const checkOnly = process.argv.includes("--check");

const s3 = new S3Client({
  region: "auto",
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
});

const hls = process.env.R2_BUCKET_HLS || "unikbiz-lms-hls";
const keys = process.env.R2_BUCKET_KEYS || "unikbiz-lms-keys";
const raw = process.env.R2_BUCKET_RAW || "unikbiz-lms-raw";

async function has(name) {
  try {
    await s3.send(new HeadBucketCommand({ Bucket: name }));
    return true;
  } catch {
    return false;
  }
}

for (const name of [hls, keys, raw]) {
  if (await has(name)) {
    console.log(`✔ ${name} exists`);
  } else if (checkOnly) {
    console.log(`✘ ${name} missing`);
  } else {
    await s3.send(new CreateBucketCommand({ Bucket: name }));
    console.log(`+ created ${name}`);
  }
}

if (!checkOnly) {
  await s3.send(
    new PutBucketLifecycleConfigurationCommand({
      Bucket: raw,
      LifecycleConfiguration: {
        Rules: [
          {
            ID: "expire-raw-after-7-days",
            Status: "Enabled",
            Filter: { Prefix: "" },
            Expiration: { Days: 7 },
            AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 },
          },
        ],
      },
    }),
  );
  console.log(`✔ ${raw}: objects expire after 7 days`);
}
console.log("\nNext: confirm Public access is OFF on all three buckets (dashboard → R2 → bucket → Settings).");
