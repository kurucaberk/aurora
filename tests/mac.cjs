const assert = require("node:assert/strict");
const {webkit} = require("playwright-core");

async function check(browser) {
  const page = await browser.newPage({viewport:{width:1380,height:920},locale:"tr-TR",reducedMotion:"reduce"});
  await page.clock.setFixedTime(new Date(2026,11,16,10));
  page.on("pageerror", error=>console.error(error.message));
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== "http://127.0.0.1:4173") return route.abort();
    const file = url.pathname === "/index.html" ? "desktop/index.html" : url.pathname.slice(1);
    if (!/^(ui\/|desktop\/|aurora-logo\.png)/.test(file)) return route.fulfill({status:404});
    await route.fulfill({path:file}).catch(()=>route.abort());
  });
  await page.addInitScript(() => {
    window.addEventListener("resize",()=>{ window.lastResizeWidth = innerWidth; });
    window.__AURORA_PRELOAD__ = { userSettings:{theme:"dark",lastView:"calendar"}, items:[] };
    window.__TAURI__ = {event:{listen:async()=>{}},core:{invoke:async cmd =>
      cmd === "desktop_get_status" ? {version:"3.3.10",autoUpdateCheck:false} : null}};
  });
  await page.goto("http://127.0.0.1:4173/index.html#calendar", {waitUntil:"domcontentloaded"});
  await page.waitForSelector("html.platform-macos #auroraTitlebar");
  await page.waitForSelector("#northAdd");
  await page.evaluate(() => document.fonts.ready);
  const issues = [];
  for (const width of [1380,1280,420,769,820,861,970,971,1024,1099,1100,1194,1250,1251,1280,1310,1380,1440,1530,1531,1728]) {
    // WebKit can publish innerWidth several frames before the native resize event.
    if (page.viewportSize().width !== width) {
      await page.evaluate(()=>{ window.lastResizeWidth = null; });
      await page.setViewportSize({width,height:920});
      await page.waitForFunction(expected=>window.lastResizeWidth===expected,width,{timeout:5000});
    }
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const boxes = await page.evaluate(() => {
      const selectors = ".tb-brand,#tbBackBtn,#tbForwardBtn,#tbUpdate,#tbPomoBtn,#tbDrawerBtn,.tb-win-controls,#sidebarBrandBtn,.sidebar .nav-item,#northAdd,#cmdPaletteBtn";
      return [...document.querySelectorAll(selectors)].map(el => {
        const {left,top,right,bottom} = el.getBoundingClientRect();
        return {id:el.id || el.dataset.view || el.className,left,top,right,bottom};
      }).filter(b=>b.right>b.left && b.bottom>b.top);
    });
    if (width>=1100 && (!boxes.some(b=>b.id==="calendar") || !boxes.some(b=>b.id==="tb-brand") ||
      boxes.some(b=>b.id==="sidebarBrandBtn"))) issues.push([width,"missing navigation or duplicate brand"]);
    if (!boxes.some(b=>b.id==="tbUpdate") || boxes.some(b=>b.id==="tb-win-controls")) issues.push([width,"controls",boxes]);
    for (const [i,a] of boxes.entries()) {
      if (a.left<0 || a.right>width || (a.top<30 && a.left<78)) issues.push([width,"edge",a]);
      if (width>=1100 && Math.abs((a.top+a.bottom)/2-45)>3) issues.push([width,"alignment",a]);
      for (const b of boxes.slice(i+1)) {
        if (a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom) issues.push([width,"overlap",a,b]);
      }
    }
  }
  for (const width of new Set(issues.map(i=>i[0]))) console.log(width,JSON.stringify(issues.filter(i=>i[0]===width).slice(0,2)));
  assert.equal(issues.length,0,JSON.stringify(issues.slice(0,6)));
}

(async()=>{
  const browser=await webkit.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
