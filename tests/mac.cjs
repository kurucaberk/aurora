const assert = require("node:assert/strict");
const {webkit} = require("playwright-core");
const {trafficLightPosition: lights} = require("../src-tauri/tauri.macos.conf.json").app.windows[0];

async function checkMacSnow(page) {
  await page.waitForSelector("#seasonalStarfield img");
  assert.equal(await page.locator("#sbEcoBtn,#desktopPerfModeSelect").count(),0);
  await page.evaluate(async () => {
    const sprites = [...document.querySelectorAll("#seasonalStarfield img")];
    await Promise.all(sprites.map(img=>img.decode()));
    if (new Set(sprites.map(img=>img.src)).size > 10 || new Set(sprites.map(img=>img.dataset.depth)).size !== 4)
      throw Error("Missing depth or unshared textures");
    if (sprites.some(img=>img.getAnimations().length)) throw Error("Reduced motion ignored");
  });
  await page.emulateMedia({reducedMotion:"no-preference"});
  await page.waitForFunction(()=>document.querySelector("#seasonalStarfield img").getAnimations().length > 0);
  for (const forceLite of [true,false]) {
    const metrics = await page.evaluate(async lite => {
      const toggle = document.getElementById("desktopPrefLite");
      if (toggle.checked !== lite) toggle.click();
      if (lite !== (localStorage.getItem("auroraPerfMode")==="lite")) throw Error("Preference did not persist");
      const field = document.getElementById("seasonalStarfield");
      const sprites = [...field.querySelectorAll("img")];
      if (lite && sprites.length>48) throw Error("Snow budget was not applied");
      await Promise.all(sprites.map(img=>img.decode()));
      const samples = ["far","mid","near","front"].map(d=>field.querySelector('[data-depth="'+d+'"]'));
      await Promise.all(samples.map(el=>el.getAnimations()[0].ready));
      const deltas=[];
      const start = samples.map(el=>el.getBoundingClientRect().top);
      let last = await new Promise(requestAnimationFrame);
      for(let i=0; i<40; i++){
        const now = await new Promise(requestAnimationFrame);
        deltas.push(now-last);
        last=now;
      }
      const displacement = samples.map((el,i)=>Math.abs(el.getBoundingClientRect().top-start[i]));
      if (displacement.some(d=>d<1)) throw Error("Static snow plane "+displacement);
      return {forceLite:lite,activeLite:window.AuroraPerf.isLite,count:sprites.length,
        medianFrameMs:deltas.sort((a,b)=>a-b)[20],p95FrameMs:deltas[37],displacement};
    },forceLite);
    console.log("Snow performance",JSON.stringify(metrics));
  }
  await page.evaluate(async () => {
    const field = document.getElementById("seasonalStarfield");
    const sprites = [...field.querySelectorAll("img")];
    const animations = sprites.map(img=>img.getAnimations()[0]);
    if (sprites.some(img=>img.getAnimations().length!==1)) throw Error("Expected one motion per flake");
    const scroller = document.getElementById("mainContent");
    const extra = document.createElement("div");
    extra.style.cssText = "height:2000px;flex:none";
    scroller.append(extra);
    await Promise.all(animations.map(a=>a.ready));
    const start = animations.map(a=>a.currentTime);
    scroller.style.setProperty("scroll-behavior","auto","important");
    const range = scroller.scrollHeight - scroller.clientHeight;
    let moved=false;
    for (const top of [100,220,430,240,60,0]) {
      scroller.scrollTop=top;
      await new Promise(resolve=>setTimeout(resolve,65));
      if (scroller.scrollTop>0) moved=true;
      if (Math.abs(field.getBoundingClientRect().top)>1 || animations.some(a=>a.playState!=="running"))
        throw Error("Scrolling displaced or stopped the snow");
    }
    extra.remove();
    if (!moved) throw Error("No scroll movement. Available range "+range);
    const stalled = animations.filter((a,i)=>!(a.currentTime>start[i]));
    if (stalled.length) throw Error("Stalled flakes "+stalled.length+" of "+animations.length+" "+start[0]+" -> "+animations[0].currentTime);
  });
}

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
    const bar = await page.locator("#auroraTitlebar").boundingBox();
    if (Math.abs(bar.y + bar.height/2 - lights.y)>2 || lights.x<bar.x+10)
      issues.push([width,"native control inset",bar,lights]);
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
      if (a.left<0 || a.right>width || (a.top<lights.y+10 && a.bottom>lights.y-10 && a.left<lights.x+56)) issues.push([width,"edge",a]);
      if (width>=1100 && Math.abs((a.top+a.bottom)/2-45)>3) issues.push([width,"alignment",a]);
      for (const b of boxes.slice(i+1)) {
        if (a.left<b.right && b.left<a.right && a.top<b.bottom && b.top<a.bottom) issues.push([width,"overlap",a,b]);
      }
    }
  }
  for (const width of new Set(issues.map(i=>i[0]))) console.log(width,JSON.stringify(issues.filter(i=>i[0]===width).slice(0,2)));
  assert.equal(issues.length,0,JSON.stringify(issues.slice(0,6)));
  await checkMacSnow(page);
}

(async()=>{
  const browser=await webkit.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
