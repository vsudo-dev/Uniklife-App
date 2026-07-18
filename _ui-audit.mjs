import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "fs";

const BASE = process.env.BASE || "http://localhost:3000";
const EMAIL = "unikbizpro@gmail.com";
const PASS = "unik@123";
const OUT = process.env.OUT || "C:/Users/saeka/AppData/Local/Temp/claude/c--Projects-Unikbiz/fee062bb-d6a7-4434-96f5-462d9f6d8816/scratchpad/shots";
mkdirSync(OUT, { recursive: true });

const ROUTES = [
  "/home","/explore","/marketplace","/messages","/profile","/communities",
  "/events","/leaderboard","/pricing","/notifications","/settings","/businesses",
  "/learning","/refer","/directory","/analytics","/ai","/workspace","/security",
];
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
];

// In-page detector: returns structured UI issues.
const DETECT = () => {
  const issues = [];
  const vw = document.documentElement.clientWidth;
  const de = document.documentElement;
  // 1. Horizontal overflow of the whole page
  if (de.scrollWidth > de.clientWidth + 2) {
    issues.push({ type: "page-horizontal-overflow", detail: `scrollWidth ${de.scrollWidth} > viewport ${de.clientWidth}` });
  }
  const els = Array.from(document.querySelectorAll("*"));
  const seenOverflowText = new Set();
  for (const el of els) {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const tag = el.tagName.toLowerCase();
    const cls = (el.className && typeof el.className === "string") ? el.className.slice(0, 60) : "";
    const label = `${tag}${el.id?"#"+el.id:""}${cls?"."+cls.trim().replace(/\s+/g,"."):""}`.slice(0,90);

    // 2. Element bleeds past right edge of viewport (off-screen content)
    if (r.right > vw + 2 && r.left >= 0 && r.width < vw * 2) {
      issues.push({ type: "element-offscreen-right", el: label, detail: `right ${Math.round(r.right)} > vw ${vw}` });
    }
    // 3. Text content clipped: scrollWidth > clientWidth on a leaf-ish text element
    const isBtn = tag === "button" || el.getAttribute("role") === "button" || tag === "a";
    if (el.scrollWidth > el.clientWidth + 2 && cs.overflowX !== "auto" && cs.overflowX !== "scroll") {
      const txt = (el.textContent || "").trim().slice(0, 40);
      if (txt && !seenOverflowText.has(label)) {
        // only flag when it actually clips (hidden/ellipsis with no title, or wrapping disabled)
        const clips = cs.overflow === "hidden" || cs.textOverflow === "ellipsis" || cs.whiteSpace === "nowrap";
        if (clips || isBtn) {
          seenOverflowText.add(label);
          issues.push({ type: isBtn ? "button-text-clipped" : "text-clipped", el: label, text: txt, detail: `scrollW ${el.scrollWidth} > clientW ${el.clientWidth}` });
        }
      }
    }
    // 4. Buttons/inputs below min touch target on mobile (< 32px tall with text)
    if (isBtn && r.height > 0 && r.height < 28 && (el.textContent||"").trim().length > 0 && window.innerWidth < 500) {
      // (informational — very small tap targets)
    }
  }
  // 5. Overlap of top-level interactive elements (buttons overlapping buttons)
  const btns = Array.from(document.querySelectorAll("button, a[role=button], [role=button]"))
    .map(b => ({ b, r: b.getBoundingClientRect() }))
    .filter(x => x.r.width > 8 && x.r.height > 8 && getComputedStyle(x.b).visibility !== "hidden");
  for (let i = 0; i < btns.length; i++) {
    for (let j = i + 1; j < btns.length; j++) {
      const a = btns[i].r, c = btns[j].r;
      // skip nested (one contains the other)
      const nested = (a.left>=c.left&&a.right<=c.right&&a.top>=c.top&&a.bottom<=c.bottom) ||
                     (c.left>=a.left&&c.right<=a.right&&c.top>=a.top&&c.bottom<=a.bottom);
      if (nested) continue;
      const ox = Math.max(0, Math.min(a.right,c.right)-Math.max(a.left,c.left));
      const oy = Math.max(0, Math.min(a.bottom,c.bottom)-Math.max(a.top,c.top));
      const area = ox*oy;
      const minArea = Math.min(a.width*a.height, c.width*c.height);
      if (area > minArea * 0.35 && area > 120) {
        const la = (btns[i].b.textContent||btns[i].b.getAttribute("aria-label")||"").trim().slice(0,24);
        const lb = (btns[j].b.textContent||btns[j].b.getAttribute("aria-label")||"").trim().slice(0,24);
        issues.push({ type: "button-overlap", el: `"${la}" ⊗ "${lb}"`, detail: `overlap ${Math.round(area)}px²` });
      }
    }
  }
  return issues;
};

const run = async () => {
  const browser = await chromium.launch({ headless: true });
  const report = {};
  const consoleErrors = {};

  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    const errs = [];
    page.on("console", m => { if (m.type()==="error") errs.push(m.text().slice(0,140)); });
    page.on("pageerror", e => errs.push("PAGEERROR: "+String(e).slice(0,140)));

    // login once per context
    await page.goto(BASE + "/login", { waitUntil: "networkidle" }).catch(()=>{});
    try {
      await page.fill('input[type=email]', EMAIL, { timeout: 8000 });
      await page.fill('input[type=password]', PASS, { timeout: 8000 });
      await page.click('button[type=submit], button:has-text("Continue"), button:has-text("Sign in")', { timeout: 8000 });
      await page.wait_for_timeout?.(0);
      await page.waitForURL(u => !String(u).includes("/login"), { timeout: 15000 }).catch(()=>{});
      await page.waitForLoadState("networkidle").catch(()=>{});
    } catch (e) { errs.push("LOGIN_FAIL: "+String(e).slice(0,100)); }

    for (const route of ROUTES) {
      const key = `${route} [${vp.name}]`;
      errs.length = 0;
      try {
        await page.goto(BASE + route, { waitUntil: "networkidle", timeout: 25000 });
        await page.waitForTimeout(700);
        const issues = await page.evaluate(DETECT);
        const shot = `${OUT}/${route.replace(/\//g,"_")}_${vp.name}.png`;
        await page.screenshot({ path: shot, fullPage: false });
        report[key] = issues;
        if (errs.length) consoleErrors[key] = [...new Set(errs)];
      } catch (e) {
        report[key] = [{ type: "nav-error", detail: String(e).slice(0,120) }];
      }
    }
    await ctx.close();
  }
  await browser.close();
  writeFileSync(OUT + "/report.json", JSON.stringify({ report, consoleErrors }, null, 2));

  // summary
  let total = 0; const byType = {};
  for (const [k, v] of Object.entries(report)) {
    for (const i of v) { total++; byType[i.type] = (byType[i.type]||0)+1; }
  }
  console.log("=== UI AUDIT SUMMARY ===");
  console.log("total issues:", total);
  console.log("by type:", JSON.stringify(byType, null, 2));
  console.log("\n=== issues per page (non-empty) ===");
  for (const [k, v] of Object.entries(report)) {
    if (v.length) console.log(`\n${k}: ${v.length}`), v.slice(0,8).forEach(i=>console.log("   -", i.type, i.el||"", i.text?`"${i.text}"`:"", i.detail||""));
  }
  const ce = Object.entries(consoleErrors).filter(([,v])=>v.length);
  if (ce.length) { console.log("\n=== console errors ==="); ce.forEach(([k,v])=>console.log(k, "->", v.slice(0,2).join(" | "))); }
};
run().catch(e => { console.error("FATAL", e); process.exit(1); });
