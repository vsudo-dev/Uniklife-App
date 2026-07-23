import { readFileSync } from "fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
const BASE="http://localhost:3000";
const env = Object.fromEntries(readFileSync("c:/Projects/Unikbiz/.env.local","utf8").split("\n").filter(l=>l.includes("=")).map(l=>{const i=l.indexOf("=");return[l.slice(0,i).trim(),l.slice(i+1).trim()];}));
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {auth:{persistSession:false}});
const LEARNING_MANAGER="35d82ea5-4135-4747-ac83-c5d70fc3d0d9";
const stamp=Math.floor(Date.now()/1000);
const email=`adminui_${stamp}@example.com`, pass="Test!2345_xyz";
const { data: u } = await admin.auth.admin.createUser({ email, password:pass, email_confirm:true, user_metadata:{name:"Admin UI"} });
await admin.from("platform_staff").insert({ user_id:u.user.id, role_id:LEARNING_MANAGER, status:"active", full_name:"Admin UI" });

const br=await chromium.launch();
const p=await (await br.newContext({viewport:{width:1300,height:1000},deviceScaleFactor:2})).newPage();
await p.goto(`${BASE}/login`,{waitUntil:"networkidle",timeout:60000});
await p.waitForSelector('input[placeholder="you@company.in"]',{timeout:60000});
await p.fill('input[placeholder="you@company.in"]', email);
await p.fill('input[placeholder="Your password"]', pass);
await p.getByRole("button",{name:"Sign in",exact:true}).click();
await p.waitForTimeout(4000);
await p.goto(`${BASE}/admin/learning`,{waitUntil:"networkidle",timeout:60000});
await p.waitForTimeout(3000);
// Courses tab
try { await p.getByRole("button",{name:/^Courses/}).first().click(); await p.waitForTimeout(1500); } catch {}
// Edit first course
try { await p.getByRole("button",{name:"Edit LMS"}).first().click(); await p.waitForTimeout(2500); } catch(e){ console.log("no Edit LMS:", e.message.slice(0,50)); }
const tabs = await p.evaluate(()=>({
  text: document.body.innerText,
  hasStudents: document.body.innerText.includes("Students"),
  hasReviews: document.body.innerText.includes("Reviews"),
  hasCertificates: document.body.innerText.includes("Certificates"),
  hasWhatLearn: document.body.innerText.includes("What you'll learn"),
}));
console.log("ADMIN EDITOR TABS:", JSON.stringify({students:tabs.hasStudents, reviews:tabs.hasReviews, certificates:tabs.hasCertificates, metaFields:tabs.hasWhatLearn}));
// click Students tab
try { await p.getByRole("tab",{name:/Students/}).click().catch(()=>p.getByText("Students",{exact:true}).first().click()); await p.waitForTimeout(2000);} catch(e){}
await p.screenshot({path:"c:/Projects/Unikbiz/.scratch-admin.png", fullPage:false});

await admin.from("platform_staff").delete().eq("user_id",u.user.id);
await admin.auth.admin.deleteUser(u.user.id);
await br.close();
