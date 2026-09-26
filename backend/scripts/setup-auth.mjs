/* One-time: enable auto-confirm, create the admin user + demo people as REAL
   Supabase Auth users (profiles auto-created by the handle_new_user trigger).
   Env: SUPABASE_ACCESS_TOKEN (PAT). Usage: node backend/scripts/setup-auth.mjs */

const REF = "tbajavepfxxgncnfunvz";
const URL = `https://${REF}.supabase.co`;
const PAT = process.env.SUPABASE_ACCESS_TOKEN;
if (!PAT) { console.error("SUPABASE_ACCESS_TOKEN not set"); process.exit(1); }

const mgmt = (path, init = {}) =>
  fetch(`https://api.supabase.com/v1/projects/${REF}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${PAT}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });

// 1. Service-role key
const keysRes = await mgmt("/api-keys?reveal=true");
const keys = await keysRes.json();
const service = keys.find?.((k) => k.name === "service_role")?.api_key;
if (!service) { console.error("no service_role key:", JSON.stringify(keys).slice(0, 300)); process.exit(1); }
console.log("service key: ok");

// 2. Auto-confirm signups (no SMTP friction)
const cfg = await mgmt("/config/auth", { method: "PATCH", body: JSON.stringify({ mailer_autoconfirm: true }) });
console.log("auth config:", cfg.status === 200 ? "autoconfirm on" : `HTTP ${cfg.status}`);

// 3. Users
const USERS = [
  { email: "unikbizpro@gmail.com", password: "Unik@123", name: "Venu Kalyan", handle: "venu-kalyan" },
  { email: "priya@demo.unikbiz.com", name: "Priya Sharma", handle: "priya-sharma" },
  { email: "arjun@demo.unikbiz.com", name: "Arjun Mehta", handle: "arjun-mehta" },
  { email: "kavya@demo.unikbiz.com", name: "Kavya Reddy", handle: "kavya-reddy" },
  { email: "rohan@demo.unikbiz.com", name: "Rohan Kulkarni", handle: "rohan-kulkarni" },
  { email: "ananya@demo.unikbiz.com", name: "Ananya Iyer", handle: "ananya-iyer" },
  { email: "vikram@demo.unikbiz.com", name: "Vikram Singh", handle: "vikram-singh" },
  { email: "neha@demo.unikbiz.com", name: "Neha Gupta", handle: "neha-gupta" },
  { email: "sandeep@demo.unikbiz.com", name: "Sandeep Verma", handle: "sandeep-verma" },
];

for (const u of USERS) {
  const res = await fetch(`${URL}/auth/v1/admin/users`, {
    method: "POST",
    headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      email: u.email,
      password: u.password ?? "UnikDemo@2026",
      email_confirm: true,
      user_metadata: { name: u.name, handle: u.handle },
    }),
  });
  const body = await res.json();
  if (res.ok) console.log(`created ${u.email} -> ${body.id}`);
  else if (`${body.msg ?? body.message ?? ""}`.match(/already|registered|exists/i)) console.log(`exists  ${u.email}`);
  else console.log(`FAIL    ${u.email}: HTTP ${res.status} ${JSON.stringify(body).slice(0, 160)}`);
}
console.log("done");
