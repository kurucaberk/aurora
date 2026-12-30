const assert = require("node:assert/strict");
const {webkit} = require("playwright-core");
const {trafficLightPosition: lights} = require("../src-tauri/tauri.macos.conf.json").app.windows[0];

async function checkMacSnow(page) {
  await page.waitForSelector("#seasonalStarfield img");
  assert.equal(await page.locator("#sbEcoBtn,#desktopPerfModeSelect").count(),0);
  await page.evaluate(async () => {
    const sprites = [...document.querySelectorAll("#seasonalStarfield img")];
    await Promise.all(sprites.map(img=>img.decode()));
    if (new Set(sprites.map(img=>img.src)).size > 14 || new Set(sprites.map(img=>img.dataset.depth)).size !== 4)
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
      const visible = sprites.reduce((n,img)=>n+Number(img.dataset.flakes || 1),0);
      if (visible !== (lite ? 36 : 56) || sprites.length > (lite ? 15 : 22)) throw Error("Snow budget "+[visible,sprites.length]);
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
      return {forceLite:lite,activeLite:window.AuroraPerf.isLite,count:visible,layers:sprites.length,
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
    scroller.style.removeProperty("scroll-behavior");
    if (!moved) throw Error("No scroll movement. Available range "+range);
    const stalled = animations.filter((a,i)=>!(a.currentTime>start[i]));
    if (stalled.length) throw Error("Stalled flakes "+stalled.length+" of "+animations.length+" "+start[0]+" -> "+animations[0].currentTime);
  });
}

// scrollTop assignments never exercise WebKit's wheel dispatch or hover hit testing.
// Replay small deltas with a stationary cursor and a decaying tail in both directions.
async function checkMacWheel(page) {
  await page.evaluate(() => { Router.navigate("settings"); });
  await page.waitForSelector("#view-settings.is-active .settings-card");
  await page.waitForFunction(()=>!document.documentElement.classList.contains("is-switching-view"));
  // Wait for layout-driven scrolls from the previous view to stop before
  // measuring a standalone gesture with no wheel momentum.
  await page.waitForFunction(()=>!document.querySelector("[data-mac-scrolling],[data-aurora-gesture]"));
  await page.evaluate(async()=>{
    const b=document.querySelector("#desktopUninstallBtn");
    const gesture=new Event("gesturestart",{bubbles:true,cancelable:true});
    b.dispatchEvent(gesture);
    b.dispatchEvent(new PointerEvent("pointerover",{bubbles:true,pointerType:"mouse"}));
    if (gesture.defaultPrevented || b.hasAttribute("data-glint") || !document.documentElement.hasAttribute("data-aurora-gesture")) throw Error("Trackpad gesture leaked into highlight");
    b.dispatchEvent(new Event("gestureend",{bubbles:true}));
    await new Promise(r=>setTimeout(r,240));
    if (document.documentElement.hasAttribute("data-aurora-gesture")) throw Error("Gesture did not settle");
  });
  const uninstall = page.locator("#desktopUninstallBtn");
  const hint = await page.locator("#desktopUninstallHint").innerText();
  assert(hint.includes("Çöp Sepeti") && !hint.includes("Windows"),hint);
  const styles=await page.evaluate(()=>{
    const remove=document.querySelector("#desktopUninstallBtn"), quit=document.querySelector("#desktopQuitAppBtn");
    return {remove:getComputedStyle(remove).backgroundColor, quit:getComputedStyle(quit).backgroundColor,
      danger:remove.classList.contains("btn-danger-solid") && !!remove.closest(".desktop-danger-row"),
      glass:quit.classList.contains("btn-soft") && !quit.closest(".desktop-danger-row")};
  });
  assert(styles.danger && styles.glass && styles.remove!==styles.quit,JSON.stringify(styles));
  await uninstall.click();
  await page.waitForFunction(()=>window.uninstallRequests===1 && !document.querySelector("#desktopUninstallBtn").disabled);
  await page.evaluate(()=>document.getElementById("mainContent").scrollTo({top:0,behavior:"instant"}));
  await page.waitForTimeout(320);
  const pos = await page.evaluate(() => {
    const scroller = document.getElementById("mainContent");
    scroller.scrollTop = 0;
    const target = document.querySelector("#view-settings .settings-card").getBoundingClientRect();
    return {x:target.left+target.width*.72,y:innerHeight*.55,range:scroller.scrollHeight-scroller.clientHeight};
  });
  assert(pos.range>250, "Settings must overflow the actual main scroller");
  await page.evaluate(()=>{
    const main=document.querySelector("#mainContent");
    const nested=document.createElement("div");
    nested.style.cssText="height:36px;overflow-y:auto";
    nested.innerHTML='<div style="height:400px"><textarea></textarea></div>';
    main.prepend(nested);
    const dispatch=(target,options)=>!target.dispatchEvent(new WheelEvent("wheel",
      {bubbles:true,cancelable:true,deltaY:1,...options}));
    for(const opts of [{deltaMode:1},{ctrlKey:true},{metaKey:true},{shiftKey:true},{deltaX:3},{cancelable:false}]) {
      if(dispatch(nested,opts)) throw Error("Modified/horizontal/native wheel intercepted");
    }
    if(dispatch(nested.querySelector("textarea"),{})) throw Error("Editor scrolled outside itself");
    // Untrusted DOM wheel events have no native default action. They must
    // remain uncancelled and never trigger a manual scrollTop assignment.
    for (let i=0; i<8; i++) if (dispatch(nested.firstChild,{deltaY:.375})) throw Error("Precision delta intercepted");
    if (nested.scrollTop!==0 || main.scrollTop!==0) throw Error("Script scrolled a nested panel");
    nested.scrollTop=400;
    if (dispatch(nested,{deltaY:12}) || main.scrollTop!==0) throw Error("Native scroll chain intercepted");
    main.dispatchEvent(new Event("pointerdown",{bubbles:true}));
    nested.remove();
  });
  await page.mouse.move(pos.x,pos.y);
  await page.evaluate(async () => {
    const field = document.getElementById("seasonalStarfield");
    const scroller = document.getElementById("mainContent");
    const samples = ["far","mid","near","front"].map(depth=>field.querySelector('[data-depth="'+depth+'"]'));
    samples.push(document.querySelector("#seasonalAuroraTopGlow canvas"));
    const motion = samples.map(el=>el.getAnimations()[0]);
    await Promise.all(motion.map(a=>a.ready));
    const start = motion.map(a=>a.currentTime);
    const frames = [];
    let guarded=0, lastMove=0, longestStill=0, previousY=null, measuredFrames=0;
    const positions=()=>samples.slice(0,4).map(el=>el.getBoundingClientRect().top);
    let prev=0, raf, peak=0, events=0, stalled=0, glints=0, cancelled=0, wheels=0;
    const onWheel=e=>{ wheels++; if(e.defaultPrevented) cancelled++; };
    scroller.addEventListener("wheel",onWheel,{passive:true});
    const watch = new MutationObserver(records=>{glints+=records.length;});
    watch.observe(scroller,{attributes:true,subtree:true,attributeFilter:["data-glint"]});
    const measure = time => {
      if (prev) frames.push(time-prev);
      if (events>0) {
        const current=positions();
        if (!previousY || current.some((y,i)=>Math.abs(y-previousY[i])>.04)) lastMove=time;
        longestStill=Math.max(longestStill,time-lastMove);
        previousY=current;
        measuredFrames++;
      }
      prev=time;
      raf=requestAnimationFrame(measure);
    };
    function onScroll() {
      peak=Math.max(peak,scroller.scrollTop);
      events++;
      if (scroller.hasAttribute("data-mac-scrolling")) guarded++;
      if (motion.some(a=>a.playState!=="running")) stalled++;
    }
    scroller.addEventListener("scroll",onScroll,{passive:true});
    raf=requestAnimationFrame(measure);
    window.finishWheelTest=()=>{
      cancelAnimationFrame(raf);
      scroller.removeEventListener("scroll",onScroll);
      scroller.removeEventListener("wheel",onWheel);
      watch.disconnect();
      frames.sort((a,b)=>a-b);
      return {peak,events,wheels,cancelled,guarded,glints,stalled,measuredFrames,longestStill,top:scroller.scrollTop,skyTop:field.getBoundingClientRect().top,
        medianMs:frames[Math.floor(frames.length*.5)],p95Ms:frames[Math.floor(frames.length*.95)],
        continuous:motion.every((a,i)=>samples[i].getAnimations()[0]===a && a.currentTime>start[i])};
    };
  });
  for (const direction of [1,-1]) {
    for (const dy of [4,8,16,24,32,42,48,54,60,60,58,54,48,42,36,30,24,20,16,12,10,8,6,4,3,2,1]) {
      await page.mouse.wheel(0,direction*dy);
      // Spread the gesture and decaying tail over multiple display frames.
      await page.waitForTimeout(10);
    }
  }
  await page.waitForTimeout(100);
  const result=await page.evaluate(()=>window.finishWheelTest());
  console.log("WebKit wheel",JSON.stringify(result));
  assert(result.wheels>0 && result.cancelled===0,"Native WebKit scrolling was intercepted");
  assert(result.events>=2 && result.peak>120 && result.top<result.peak, "Wheel did not move both ways");
  assert(result.continuous && !result.stalled && Math.abs(result.skyTop)<=1);
  assert(result.measuredFrames>=10 && result.longestStill<120,"Stationary snow during momentum "+JSON.stringify(result));
  assert.equal(result.guarded,result.events);
  await page.waitForFunction(()=>!document.querySelector("[data-mac-scrolling],[data-aurora-gesture]"));
  // While a scroll is in progress, hover alone must not start a new highlight
  // or interfere with a click. After settling, the same button lights up again.
  const check = await page.evaluate(async () => {
    const section = document.getElementById("mainContent");
    const button = section.querySelector("#view-settings button:not(:disabled)");
    const card = section.querySelector(".settings-card");
    const glass = () => getComputedStyle(card).backdropFilter || getComputedStyle(card).webkitBackdropFilter;
    const before = glass();
    const hover = () => button.dispatchEvent(new PointerEvent("pointerover",{bubbles:true,pointerType:"mouse"}));
    section.dispatchEvent(new Event("scroll"));
    hover();
    const during = {glint:button.hasAttribute("data-glint"),transition:getComputedStyle(button).transitionDuration,
      interactive:getComputedStyle(button).pointerEvents!=="none",blur:glass()};
    await new Promise(resolve=>setTimeout(resolve,300));
    hover();
    return {before,during,settled:!section.hasAttribute("data-mac-scrolling"),
      restored:!matchMedia("(hover:hover) and (pointer:fine)").matches || button.hasAttribute("data-glint")};
  });
  assert(check.before.includes("blur(") && check.during.blur === check.before,JSON.stringify(check));
  assert(check.settled && check.restored && check.during.interactive && !check.during.glint,JSON.stringify(check));
  assert.equal(check.during.transition,"0s");
  await page.mouse.move(1,1);
}

async function checkTurkishPlans(page) {
  page.setDefaultTimeout(6500);
  await page.clock.setFixedTime(new Date("2026-12-21T15:08:00+03:00"));
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.evaluate(()=>Router.navigate("home"));
  const saved = () => page.evaluate(async()=>{
    await DataStore.whenWritesSettled();
    return window.savedPlans.map(({date,time,title})=>[date,time,title]);
  });
  const expected = [];
  for (const quote of ["'", "’"]) {
    for (const [input,date,time,title] of [
      ["24 Aralık 2026 saat 14:00"+quote+"te Skydive test etkinliği","2026-12-24","14:00","Skydive test etkinliği"],
      ["Yarın saat 14:30"+quote+"da Skydive ikinci test","2026-12-22","14:30","Skydive ikinci test"],
      ["Yarın saat 14.30"+quote+"da Skydive ikinci test","2026-12-22","14:30","Skydive ikinci test"]
    ]) {
      await page.fill("#quickPlanInput",input);
      const hint = await page.innerText("#quickPlanDetectedHint");
      assert.ok(hint.includes(Number(date.slice(-2))+" Aralık "+time), hint);
      await page.press("#quickPlanInput","Enter");
      expected.push([date,time,title]);
      assert.deepEqual(await saved(),expected);
    }
  }
  await page.evaluate(()=>{ Router.navigate("calendar"); CalendarView.focusDate("2026-12-22"); });
  const suppressed = await page.evaluate(() => {
    const panel = document.getElementById("dayDetailPanel");
    if (!panel) throw Error("Missing calendar detail panel");
    document.getElementById("mainContent").dispatchEvent(new Event("scroll"));
    CalendarView.animateDetailTransition("2026-12-21");
    return !CalendarView._dayMotions?.length;
  });
  assert(suppressed, "Calendar transition during momentum scroll");
  // Bring the action into the nested day panel viewport after simulating momentum.
  await page.locator("#calFormSubmitBtn").evaluate(button=>button.scrollIntoView({block:"center",behavior:"instant"}));
  await page.click("#calFormSubmitBtn");
  assert.equal(await page.locator("#calItemTitle").evaluate(el=>el.validationMessage),"Lütfen bir başlık girin.");
  assert.equal(await page.textContent("#toast"),"Lütfen bir başlık girin.");
  assert.deepEqual(await saved(),expected);
  await page.fill("#calItemTitle","Manuel seçim");
  await page.click("#calItemType");
  await page.waitForSelector("#auroraPicker[role=listbox]");
  await page.keyboard.press("Escape");
  assert.equal(await page.inputValue("#calItemType"), "event");
  await page.click("#calItemTime");
  assert(await page.locator(".pastel-picker-time").evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return rect.top>=document.querySelector("#auroraTitlebar").getBoundingClientRect().bottom &&
      rect.bottom<=innerHeight && rect.right<=innerWidth;
  }));
  await page.locator(".pp-time-col").first().getByText("14",{exact:true}).click();
  await page.locator(".pp-time-col").last().getByText("30",{exact:true}).click();
  await page.click("#calFormSubmitBtn");
  expected.push(["2026-12-22","14:30","Manuel seçim"]);
  assert.deepEqual(await saved(),expected);

  await page.evaluate(()=>Router.navigate("aurora-ai"));
  await page.fill("#aiHubInput","Bugünkü planımı özetle");
  await page.click("#aiHubSendBtn");
  await page.waitForFunction(()=>window.summaryRequest && !AuroraAiHub.sending);
  assert.equal(await page.evaluate(()=>window.summaryRequest),"Bugünkü planımı özetle");
  const response = page.locator("#aiHubMessages .is-assistant").last();
  assert.match(await response.innerText(),/21\.12\.2026/);
  assert.doesNotMatch(await response.innerText(),/2026-12-/);
  const buttons = response.locator(".ai-hub-act-btn");
  assert.equal(await buttons.count(),2);
  assert.equal((await buttons.first().innerText()).trim(),"Takvime ekle · Odak çalışması · Bugün 15:09");
  assert.equal((await buttons.last().innerText()).trim(),"Takvime ekle · Yarınki ders · Yarın 09:00");
  await page.clock.setFixedTime(new Date("2026-12-21T15:10:00+03:00"));
  await buttons.first().click();
  assert.deepEqual(await saved(),expected);
  await buttons.last().click();
  expected.push(["2026-12-22","09:00","Yarınki ders"]);
  assert.deepEqual(await saved(),expected);
  console.log("Turkish quick plans, manual time, validation and AI summary passed");
}

async function check(browser) {
  const page = await browser.newPage({viewport:{width:1380,height:920},deviceScaleFactor:2,locale:"tr-TR",timezoneId:"Europe/Istanbul",reducedMotion:"reduce"});
  await page.clock.setFixedTime(new Date("2026-12-16T10:00:00+03:00"));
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
    window.savedPlans=[];
    window.__TAURI__ = {event:{listen:async()=>{}},core:{invoke:async (cmd,args)=>{
      if (cmd==="desktop_uninstall") { window.uninstallRequests=(window.uninstallRequests||0)+1; return false; }
      if (cmd==="desktop_get_status") return {version:"3.4.0",autoUpdateCheck:false};
      if (cmd==="create_item") { window.savedPlans.push(args.item); return args.item; }
      if (cmd==="create_chat_session") return {ok:true,session:{id:"summary",title:args.title}};
      if (cmd==="ai_chat") {
        window.summaryRequest=args.payload.message;
        const actions=["09:00","11:00","14:00","15:08","15:09"].map(time=>({
          op:"add",date:"2026-12-21",time,title:"Odak çalışması",type:"event"
        }));
        actions.push({op:"add",date:"2026-12-22",time:"09:00",title:"Yarınki ders",type:"event"});
        return {reply:"2026-12-21 için planın hazır.", actions};
      }
      return null;
    }}};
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
  await checkMacWheel(page);
  await checkTurkishPlans(page);
}

(async()=>{
  const browser=await webkit.launch();
  try { await check(browser); } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;});
