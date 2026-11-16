/* Add or remove a signing-certificate fingerprint in
   `public/.well-known/assetlinks.json`, then optionally ask Google whether it
   verifies.

     node frontend/scripts/set-applink-fingerprint.mjs add <SHA256>
     node frontend/scripts/set-applink-fingerprint.mjs remove <SHA256>
     node frontend/scripts/set-applink-fingerprint.mjs list
     node frontend/scripts/set-applink-fingerprint.mjs check     # asks Google

   WHY A SCRIPT FOR A FOUR-LINE JSON FILE
     Because getting it wrong is silent. Android App Links do not error when
     the fingerprint is missing or malformed — they simply stop opening in the
     app, and every shared app.uniklife.com link quietly opens in a browser
     instead. There is nothing in the app, the build or the store listing to
     point at afterwards.

     So this validates the format (64 hex digits in 32 colon-separated pairs,
     uppercase), refuses a duplicate, and keeps the file's shape intact rather
     than trusting a hand edit at the end of a release.

   WHY MORE THAN ONE FINGERPRINT
     The array is a list on purpose: a package can be signed by several keys
     and all of them are legitimate at once. Here there are two —

       · the debug key, which signs the sideloaded APKs published to R2, and
       · Play's app signing key, once the store listing is live.

     With Play App Signing, Google re-signs the bundle, so the certificate on
     a Play-installed device is GOOGLE'S, not the upload key's. Adding the
     upload key here does nothing; adding Play's is the whole point.

   WHERE PLAY'S FINGERPRINT COMES FROM
     Play Console → Test and release → Setup → App signing → "App signing key
     certificate" → SHA-256 certificate fingerprint. It is not available
     through the Play Developer API — `edits.bundles.list` returns the SHA-256
     of the uploaded *file*, which is a different thing and will not work here.

   AFTER CHANGING THIS FILE the web app must be redeployed, because the file
   is served from `public/`. Then run `check`. */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath as __toPath } from "node:url";
// Paths below are relative to frontend/ — pin the cwd so this runs from anywhere.
process.chdir(__toPath(new URL("..", import.meta.url)));


const FILE = "public/.well-known/assetlinks.json";
const HOST = "app.uniklife.com";
const PKG = "com.uniklife.app";
const FP = /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/;

const [, , cmd, rawArg] = process.argv;

function load() {
  const json = JSON.parse(readFileSync(FILE, "utf8"));
  const entry = json.find(
    (e) => e?.target?.namespace === "android_app" && e?.target?.package_name === PKG,
  );
  if (!entry) throw new Error(`No android_app entry for ${PKG} in ${FILE}`);
  return { json, entry };
}

function save(json) {
  writeFileSync(FILE, `${JSON.stringify(json, null, 2)}\n`);
}

function normalise(v) {
  const s = String(v || "").trim().toUpperCase().replace(/\s+/g, "");
  /* Accept the bare-hex form some consoles copy, and colonise it. */
  const bare = s.replace(/:/g, "");
  if (/^[0-9A-F]{64}$/.test(bare)) return bare.match(/../g).join(":");
  return s;
}

async function check() {
  const url =
    "https://digitalassetlinks.googleapis.com/v1/assetlinks:check" +
    `?source.web.site=https://${HOST}` +
    `&relation=delegate_permission/common.handle_all_urls` +
    `&target.android_app.package_name=${PKG}`;
  const { entry } = load();
  let any = false;
  for (const fp of entry.target.sha256_cert_fingerprints) {
    const res = await fetch(`${url}&target.android_app.certificate.sha256_fingerprint=${fp}`);
    const j = await res.json().catch(() => ({}));
    const ok = j.linked === true;
    any ||= ok;
    console.log(`${ok ? "verified" : "NOT verified"}  ${fp}`);
    if (!ok && j.debugString) console.log(`   ${String(j.debugString).split("\n")[0]}`);
  }
  console.log(any ? "\nAt least one key verifies — App Links will open in the app." : "\nNothing verifies yet.");
}

const { json, entry } = cmd === "check" ? { json: null, entry: null } : load();

if (cmd === "check") {
  await check();
} else if (cmd === "list") {
  entry.target.sha256_cert_fingerprints.forEach((f) => console.log(f));
} else if (cmd === "add" || cmd === "remove") {
  const fp = normalise(rawArg);
  if (!FP.test(fp)) {
    console.error(
      `Not a SHA-256 fingerprint: ${rawArg}\n` +
        "Expected 32 colon-separated hex pairs, e.g. AB:CD:...:EF (bare hex is accepted too).",
    );
    process.exit(1);
  }
  const list = entry.target.sha256_cert_fingerprints;
  if (cmd === "add") {
    if (list.includes(fp)) {
      console.log("Already present, nothing to do.");
      process.exit(0);
    }
    list.push(fp);
  } else {
    const i = list.indexOf(fp);
    if (i < 0) {
      console.log("Not present, nothing to do.");
      process.exit(0);
    }
    if (list.length === 1) {
      console.error("Refusing to remove the last fingerprint — that breaks App Links for everyone.");
      process.exit(1);
    }
    list.splice(i, 1);
  }
  save(json);
  console.log(`${cmd === "add" ? "Added" : "Removed"} ${fp}`);
  console.log(`\n${FILE} now lists:`);
  list.forEach((f) => console.log(`  ${f}`));
  console.log("\nNext: npm run cf:deploy, then `node frontend/scripts/set-applink-fingerprint.mjs check`.");
} else {
  console.log(
    "Usage:\n" +
      "  node frontend/scripts/set-applink-fingerprint.mjs add <SHA256>\n" +
      "  node frontend/scripts/set-applink-fingerprint.mjs remove <SHA256>\n" +
      "  node frontend/scripts/set-applink-fingerprint.mjs list\n" +
      "  node frontend/scripts/set-applink-fingerprint.mjs check",
  );
  process.exit(1);
}
