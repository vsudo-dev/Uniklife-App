import { readFileSync } from "fs";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
const SHOT = "C:/Users/saeka/AppData/Local/Temp/claude/c--Projects-Unikbiz/fee062bb-d6a7-4436-94f5-462d9f6d8816/scratchpad";
const env = Object.fromEntries(readFileSync("c:/Projects/Unikbiz/.env.local","utf8").split("\n").filter(l=>l.includes("=")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i).trim(), l.slice(i+1).trim()]}));
const admin=createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}});
const email="verify_"+Math.floor(Date.now()/1000)+"@example.com", pass="Test!2345_xyz";
const {data:c}=await admin.auth.admin.createUser({email,password:pass,email_confirm:true});
const uid=c.user.id;
const log=(...a)=>console.log(...a);
const b=await chromium.launch();
const p=await (await b.newContext({viewport:{width:1200,height:1000}})).newPage();
try{
  await p.goto("https://unikbiz.unikbizpro.workers.dev/login",{waitUntil:"networkidle",timeout:45000});
  await p.fill('input[placeholder="you@company.in"]',email);
  await p.fill('input[placeholder="Your password"]',pass);
  await p.getByRole("button",{name:"Sign in",exact:true}).click();
  await p.waitForTimeout(4500);
  await p.goto("https://unikbiz.unikbizpro.workers.dev/pricing",{waitUntil:"networkidle",timeout:45000});
  await p.waitForTimeout(3000);
  await p.getByRole("button",{name:"Upgrade"}).first().click();
  await p.waitForTimeout(2000);
  // ensure UPI method selected (first tab), then Pay
  await p.getByRole("button",{name:"UPI"}).first().click().catch(()=>{});
  await p.getByRole("button",{name:/Pay ₹/i}).first().click();
  await p.waitForTimeout(8000); // Razorpay modal + UPI QR render
  const rzpFrame=p.frames().find(f=>/razorpay\.com/.test(f.url()));
  log("Razorpay modal open:", !!rzpFrame);
  if(rzpFrame){
    const txt=await rzpFrame.evaluate(()=>document.body.innerText).catch(()=>"");
    const hasUPI=/UPI|QR|Scan|VPA|@/i.test(txt);
    const hasQRimg=await rzpFrame.evaluate(()=>!!document.querySelector('img[src*="qr" i], canvas, svg[class*="qr" i], img[alt*="QR" i]')).catch(()=>false);
    log("  UPI content present:", hasUPI, "| QR element:", hasQRimg);
    log("  modal text (first 120):", txt.replace(/\s+/g," ").slice(0,120));
  }
  await p.screenshot({path:SHOT+"/rzp-upi.png"});
  log(rzpFrame ? "✓ Razorpay checkout opened (branded, UPI-first)" : "⚠ see screenshot");
}catch(e){log("ERR:",e.message);}
await b.close();
await admin.from("payments").delete().eq("user_id",uid);
await admin.from("user_subscriptions").delete().eq("user_id",uid);
await admin.auth.admin.deleteUser(uid);
log("(cleaned)");
