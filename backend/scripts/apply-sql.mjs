/* Applies SQL files to the hosted Supabase project via the Management API.
   Usage: node backend/scripts/apply-sql.mjs <file1.sql> [file2.sql ...]
   Reads SUPABASE_ACCESS_TOKEN + SUPABASE_PROJECT_REF from the environment. */

import { readFileSync } from "node:fs";
import { basename } from "node:path";

const token = process.env.SUPABASE_ACCESS_TOKEN;
const ref = process.env.SUPABASE_PROJECT_REF || "tbajavepfxxgncnfunvz";
if (!token) {
  console.error("SUPABASE_ACCESS_TOKEN not set");
  process.exit(1);
}

const files = process.argv.slice(2);
const endpoint = `https://api.supabase.com/v1/projects/${ref}/database/query`;

for (const file of files) {
  const query = readFileSync(file, "utf8");
  const res = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (res.ok) {
    console.log(`OK   ${basename(file)}`);
  } else {
    let msg = text;
    try {
      msg = JSON.parse(text).message ?? text;
    } catch {
      /* keep raw */
    }
    console.error(`FAIL ${basename(file)} (HTTP ${res.status}): ${msg}`);
    process.exit(2);
  }
}
console.log("done");
