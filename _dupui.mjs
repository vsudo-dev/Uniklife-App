import { chromium } from "playwright";
const SHOT="C:/Users/saeka/AppData/Local/Temp/claude/c--Projects-Unikbiz/3945ec5d-64b2-42c1-8282-29b99a714eae/scratchpad";
const BASE="https://unikbiz.unikbizpro.workers.dev";
const b=await chromium.launch();
const p=await (await b.newContext({viewport:{width:1360,height:850}})).newPage();
await p.goto(`${BASE}/login`,{waitUntil:"networkidle",timeout:60000}); await p.waitForTimeout(2500);
await p.locator('input[type="email"], input[autocomplete="email"]').first().fill("audit_mobile@example.com");
await p.locator('input[type="password"]').first().fill("Testpass123");
await p.getByRole("button",{name:/sign in/i}).first().click(); await p.waitForTimeout(6000);
await p.goto(`${BASE}/messages`,{waitUntil:"networkidle",timeout:60000}); await p.waitForTimeout(5000);
await p.locator("button").filter({hasText:/Unikbiz Admin/}).first().click(); await p.waitForTimeout(3000);
// exact card headers only (uppercase label inside the bubble), and where they live
const info=await p.evaluate(()=>{
  const hits=[...document.querySelectorAll("*")].filter(e=>e.children.length===0 && /^INVOICE INV-\d+$/.test((e.textContent||"").trim()));
  return hits.map(h=>{
    let n=h, path=[];
    for(let i=0;i<6&&n;i++){ path.push(n.tagName+(n.className?"."+String(n.className).split(" ")[0]:"")); n=n.parentElement; }
    return {text:h.textContent.trim(), rect:h.getBoundingClientRect().top.toFixed(0), path:path.join(" < ")};
  });
});
console.log("exact card headers:", info.length);
info.forEach(i=>console.log(`  "${i.text}" top=${i.rect}`));
await p.screenshot({path:`${SHOT}/dup-final.png`});
await b.close();
