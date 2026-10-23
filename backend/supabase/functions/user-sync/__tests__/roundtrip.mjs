/** Full round trip against a live HTTP peer: pull, then push, then replay. */
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/* Repo-relative, so it keeps working if the project folder is renamed or moved. */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../../..");
const envPath = ["frontend/.env.local", ".env.local"].map((p) => path.join(root, p)).find((p) => fs.existsSync(p));

const env = Object.fromEntries(
  fs.readFileSync(envPath, "utf8").split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const admin = createClient(URL_, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const MOCK = `${URL_}/functions/v1/mock-partner`;

let PASS = 0, FAIL = 0;
const check = (n, ok, d = "") => ok ? (PASS++, console.log(`  PASS  ${n}`)) : (FAIL++, console.log(`  FAIL  ${n}  -> ${d}`));

const { data: link } = await admin.auth.admin.generateLink({ type: "magiclink", email: "unikbizpro@gmail.com" });
const anonC = createClient(URL_, ANON, { auth: { persistSession: false } });
const { data: sess } = await anonC.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "email" });
const call = async (b) => {
  const r = await fetch(`${URL_}/functions/v1/user-sync`, {
    method: "POST",
    headers: { Authorization: `Bearer ${sess.session.access_token}`, apikey: ANON, "Content-Type": "application/json" },
    body: JSON.stringify(b),
  });
  return { s: r.status, b: await r.json() };
};

// --- clean slate -----------------------------------------------------------
await admin.from("sync_connections").delete().eq("key", "mock_partner");
for (const e of ["ravi.mock@example.com", "sita.mock@example.com", "bad.mock@example.com"]) {
  const { data: p } = await admin.from("profiles").select("id").eq("email", e).maybeSingle();
  if (p) await admin.auth.admin.deleteUser(p.id);
}

const { data: conn } = await admin.from("sync_connections").insert({
  key: "mock_partner", name: "Mock partner", direction: "both", active: true,
  base_url: MOCK, push_path: "/users/sync",
  // The partner keys records on member_ref, not id — configured on the
  // connection so the SCHEDULED pull uses it too, not just a manual one.
  pull_path: "/users", list_key: "data", id_path: "member_ref",
  hmac_secret_ref: "MOCK_PARTNER_HMAC", max_rows_per_run: 50,
}).select("id").single();
const CID = conn.id;

// Their field names differ from ours deliberately, so the mapper does real work.
await admin.from("sync_field_mappings").upsert({
  connection_id: CID, direction: "in",
  mapping: { fields: [
    { target: "email", source: "contact.email_address", required: true },
    { target: "handle", source: "login" },
    { target: "name", source: "display_name" },
    { target: "phone", source: "contact.mobile_no" },
    { target: "uniklife_journey", source: "programme.level_code", required: true },
  ] },
}, { onConflict: "connection_id,direction" });
await admin.from("sync_field_mappings").upsert({
  connection_id: CID, direction: "out",
  mapping: { fields: [
    { target: "email_address", source: "email" },
    { target: "level_code", source: "uniklife_journey" },
  ] },
}, { onConflict: "connection_id,direction" });
await admin.from("sync_field_ownership").insert([
  { connection_id: CID, canonical_field: "uniklife_journey", owner: "remote" },
  { connection_id: CID, canonical_field: "phone", owner: "remote" },
  { connection_id: CID, canonical_field: "name", owner: "remote" },
  { connection_id: CID, canonical_field: "email", owner: "local" },
]);

console.log("0. the mock is reachable and speaks the contract");
{
  const r = await fetch(`${MOCK}/users?limit=50`, { headers: { apikey: ANON } });
  const b = await r.json();
  check("list endpoint returns members", r.status === 200 && b.data?.length === 3, JSON.stringify(b).slice(0, 120));
}

console.log("\n1. test_connection against a real peer");
{
  const r = await call({ action: "test_connection", connection_id: CID });
  const reach = r.b.checks?.find((c) => c.name === "Reachability");
  check("reports reachable", reach?.ok === true, reach?.detail);
  const map = r.b.checks?.find((c) => c.name === "Inbound mapping");
  check("mapping valid", map?.ok === true, map?.detail);
}

console.log("\n2. pull — a real HTTP fetch, mapped and applied");
{
  const r = await call({ action: "pull", connection_id: CID });
  check("fetched all three records", r.b.total === 3, JSON.stringify(r.b));
  check("two applied", r.b.applied === 2, JSON.stringify(r.b));
  check("the unmapped level failed", r.b.failed === 1, JSON.stringify(r.b));
  check("failure names PLATINUM", (r.b.failures?.[0]?.reason ?? "").includes("PLATINUM"), JSON.stringify(r.b.failures));

  const { data: ravi } = await admin.from("profiles").select("handle,name,phone,uniklife_journey,updated_by_origin").eq("email", "ravi.mock@example.com").maybeSingle();
  check("member created from their field names", ravi?.handle === "ravi_textiles", JSON.stringify(ravi));
  check("MSGB mapped through", ravi?.uniklife_journey === "msgb", JSON.stringify(ravi));
  check("origin tagged for echo prevention", ravi?.updated_by_origin === "sync:mock_partner", JSON.stringify(ravi));
  const { data: bad } = await admin.from("profiles").select("id").eq("email", "bad.mock@example.com").maybeSingle();
  check("the failed record created NO member", !bad, JSON.stringify(bad));
}

console.log("\n3. pull again — watermark means nothing is re-applied");
{
  const r = await call({ action: "pull", connection_id: CID });
  check("watermark held back the second pull", r.b.total === 0 || r.b.applied === 0, JSON.stringify(r.b));
}

console.log("\n4. push — a real POST to their endpoint, signed");
{
  const { data: ravi } = await admin.from("profiles").select("id").eq("email", "ravi.mock@example.com").single();
  await admin.from("profiles").update({ sync_consent_at: new Date().toISOString() }).eq("id", ravi.id);
  await admin.from("sync_cursors").delete().eq("connection_id", CID).eq("resource", "outbound");
  await admin.from("profiles").update({ uniklife_journey: "sip", updated_by_origin: "admin" }).eq("id", ravi.id);

  const r = await call({ action: "push", connection_id: CID });
  check("enqueued the change", r.b.enqueued >= 1, JSON.stringify(r.b));
  check("delivered successfully", r.b.sent >= 1, JSON.stringify(r.b));

  check("delivery not rejected — our signature verified on their side", r.b.failed === 0, JSON.stringify(r.b));

  // Prove the 401 path is real: point the connection at a wrong secret and
  // confirm the same push now fails. Otherwise "sent" only means "they
  // answered 200", which a mock that ignores signatures would also do.
  await admin.from("sync_connections").update({ hmac_secret_ref: "NOT_A_REAL_SECRET" }).eq("id", CID);
  await admin.from("sync_cursors").delete().eq("connection_id", CID).eq("resource", "outbound");
  const { data: r2 } = await admin.from("profiles").select("id").eq("email", "ravi.mock@example.com").single();
  await admin.from("profiles").update({ uniklife_journey: "vkm", updated_by_origin: "admin" }).eq("id", r2.id);
  const bad = await call({ action: "push", connection_id: CID });
  check("an unsigned delivery is rejected by the partner", bad.b.failed >= 1, JSON.stringify(bad.b));
  await admin.from("sync_connections").update({ hmac_secret_ref: "MOCK_PARTNER_HMAC" }).eq("id", CID);
}

console.log("\n5. outbound replay — the path never previously exercised");
{
  const { data: ravi } = await admin.from("profiles").select("id").eq("email", "ravi.mock@example.com").single();
  await admin.from("sync_dead_letters").insert({
    connection_id: CID, direction: "out",
    payload: { type: "user.updated", external_id: "MP-1001", data: { level_code: "vkm" } },
    error: "simulated failure",
  });
  const { data: dl } = await admin.from("sync_dead_letters").select("id").eq("connection_id", CID).eq("direction", "out").is("replayed_at", null).limit(1);
  const r = await call({ action: "replay", id: dl[0].id });
  check("outbound replay accepted", r.b.ok === true && r.b.direction === "out", JSON.stringify(r.b));
  const { data: q } = await admin.from("sync_outbound_queue").select("status").eq("connection_id", CID).eq("status", "pending");
  check("requeued for delivery", (q ?? []).length >= 1, JSON.stringify(q));
  const p = await call({ action: "push", connection_id: CID });
  check("replayed item delivered", p.b.sent >= 1, JSON.stringify(p.b));
}

console.log("\n6. echo — their webhook about our own change is dropped");
{
  await admin.from("sync_cursors").delete().eq("connection_id", CID);
  const { data: ravi } = await admin.from("profiles").select("id").eq("email", "ravi.mock@example.com").single();
  await admin.from("profiles").update({ uniklife_journey: "ubm", updated_by_origin: "sync:mock_partner" }).eq("id", ravi.id);
  const r = await call({ action: "push", connection_id: CID });
  check("not pushed back to its originator", r.b.enqueued === 0, JSON.stringify(r.b));
}

// --- cleanup ---------------------------------------------------------------
for (const e of ["ravi.mock@example.com", "sita.mock@example.com", "bad.mock@example.com"]) {
  const { data: p } = await admin.from("profiles").select("id").eq("email", e).maybeSingle();
  if (p) await admin.auth.admin.deleteUser(p.id);
}
await admin.from("sync_connections").delete().eq("key", "mock_partner");
await admin.from("domain_events").delete().eq("topic", "user.level_changed");

console.log(`\n${PASS} passed, ${FAIL} failed`);
process.exit(FAIL ? 1 : 0);
