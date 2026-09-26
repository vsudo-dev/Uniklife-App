/* Move the public media domain, and take the existing URLs with it.
 *
 *   node --env-file=frontend/.env.local backend/scripts/switch-storage-domain.mjs <new-base-url> [--apply]
 *
 * Example:
 *   node --env-file=frontend/.env.local backend/scripts/switch-storage-domain.mjs https://storage.uniklife.dev
 *   node --env-file=frontend/.env.local backend/scripts/switch-storage-domain.mjs https://storage.uniklife.dev --apply
 *
 * Dry run by default: it prints every row it would touch and changes nothing.
 *
 * WHY THIS IS A SCRIPT AND NOT AN ADMIN SETTING
 *
 * `storage_settings.r2_public_base_url` is what every NEW public media URL is
 * built from, and changing it in the admin panel takes two seconds. But the
 * URLs already written into `profiles.avatar_url`, `post_media.url`,
 * `businesses.logo_url` and the rest are absolute and stored — they keep
 * pointing at the old host forever. Change the setting alone and you get a
 * product where new uploads work, old images 404, and nothing anywhere says
 * why. The two halves have to move together.
 *
 * THE PREFLIGHT IS THE POINT
 *
 * Before touching a single row this checks that the new host actually serves
 * an object. A base URL whose DNS does not resolve — an R2 custom domain that
 * was never attached, say — would otherwise be written into every media URL in
 * the database, breaking all of it at once and quietly. Pass --force only if
 * you know better than the check.
 */

import process from "node:process";

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const force = argv.includes("--force");
const newBase = (argv.find((a) => !a.startsWith("--")) ?? "").replace(/\/+$/, "");

if (!/^https:\/\/[a-z0-9.-]+$/i.test(newBase)) {
  console.error("Usage: node --env-file=frontend/.env.local backend/scripts/switch-storage-domain.mjs https://storage.example.com [--apply]");
  process.exit(1);
}

const ref = process.env.SUPABASE_PROJECT_REF || "tbajavepfxxgncnfunvz";
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const restUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || `https://${ref}.supabase.co`).replace(/\/+$/, "");
if (!serviceKey) {
  console.error("SUPABASE_SERVICE_ROLE_KEY missing — run with --env-file=frontend/.env.local");
  process.exit(1);
}

async function rest(path, init = {}) {
  const res = await fetch(`${restUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${path} → ${res.status} ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

/* Every column that stores an absolute media URL. Keep in step with the
   storage gateway: a column added here without being added there is a column
   whose images break on the next move. */
const COLUMNS = [
  ["profiles", "avatar_url"],
  ["profiles", "cover_url"],
  ["businesses", "logo_url"],
  ["businesses", "cover_url"],
  ["post_media", "url"],
  ["post_media", "poster_url"],
  ["events", "cover_url"],
  ["courses", "cover_url"],
  ["lessons", "poster_url"],
  ["communities", "cover_url"],
  ["communities", "logo_url"],
];

const [settings] = await rest("storage_settings?select=r2_public_base_url&limit=1");
const oldBase = (settings?.r2_public_base_url ?? "").replace(/\/+$/, "");
if (!oldBase) {
  console.error("No r2_public_base_url set — nothing to move from.");
  process.exit(1);
}
if (oldBase === newBase) {
  console.log(`Already on ${newBase}. Nothing to do.`);
  process.exit(0);
}

const oldHost = oldBase.replace(/^https?:\/\//, "");
console.log(`from : ${oldBase}`);
console.log(`to   : ${newBase}`);
console.log(apply ? "mode : APPLY\n" : "mode : dry run (pass --apply to write)\n");

/* ---- preflight: does the new host actually serve an object? ------------- */

async function preflight() {
  /* Find a real key on the old host so we can ask the new one for the same
     object — a 200 on the root proves nothing, buckets usually 404 it. */
  let sample = null;
  for (const [table, column] of COLUMNS) {
    try {
      const rows = await rest(`${table}?select=${column}&${column}=ilike.${encodeURIComponent(oldBase + "%")}&limit=1`);
      if (rows?.[0]?.[column]) { sample = rows[0][column]; break; }
    } catch { /* table or column may not exist; keep looking */ }
  }
  if (!sample) {
    console.log("preflight: no existing media to probe with — checking the host answers at all.");
    const res = await fetch(newBase, { method: "HEAD" }).catch(() => null);
    if (!res) throw new Error(`${newBase} did not respond. Attach it as an R2 custom domain first.`);
    console.log(`preflight: ${newBase} responded ${res.status}.`);
    return;
  }
  const probe = sample.replace(oldBase, newBase);
  const res = await fetch(probe, { method: "HEAD" }).catch(() => null);
  if (!res) throw new Error(`${probe}\n  did not respond. Attach ${newBase} as an R2 custom domain on the bucket first.`);
  if (res.status >= 400) throw new Error(`${probe}\n  returned ${res.status}. The domain resolves but is not serving the bucket.`);
  console.log(`preflight: ${probe.split("/").pop()} serves ${res.status} on the new host.`);
}

try {
  await preflight();
} catch (e) {
  console.error(`\nPREFLIGHT FAILED\n  ${e.message}`);
  if (!force) {
    console.error("\nRefusing to rewrite media URLs onto a host that is not serving them.");
    console.error("Pass --force to override, but read the message above first.");
    process.exit(2);
  }
  console.error("\n--force given; continuing anyway.");
}

/* ---- the rewrite -------------------------------------------------------- */

let total = 0;
for (const [table, column] of COLUMNS) {
  let rows;
  try {
    rows = await rest(`${table}?select=id,${column}&${column}=ilike.${encodeURIComponent("%" + oldHost + "%")}`);
  } catch {
    continue; // table or column not present in this schema
  }
  if (!rows?.length) continue;
  total += rows.length;
  console.log(`${table}.${column}: ${rows.length}`);
  if (!apply) continue;
  for (const row of rows) {
    const next = String(row[column]).split(oldBase).join(newBase);
    await rest(`${table}?id=eq.${row.id}`, { method: "PATCH", body: JSON.stringify({ [column]: next }) });
  }
}

console.log(`\n${total} stored URL(s)${apply ? " rewritten" : " would be rewritten"}.`);

if (apply) {
  const [cur] = await rest("storage_settings?select=id&limit=1");
  await rest(`storage_settings?id=eq.${cur.id}`, {
    method: "PATCH",
    body: JSON.stringify({ r2_public_base_url: newBase }),
  });
  console.log(`storage_settings.r2_public_base_url → ${newBase}`);
  console.log("\nStill to do by hand:");
  console.log("  · src/app/layout.tsx preconnect hint still names the old host");
  console.log("  · next.config.ts CSP connect-src must allow the new one");
  console.log("  · redeploy the web app so both take effect");
} else {
  console.log("\nDry run. Re-run with --apply to write.");
}
