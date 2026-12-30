// Render the packaged desktop document and styles. Replace only native IPC.
const assert = require("node:assert/strict");
const { chromium } = require("playwright-core");

async function checkWeekInChat(page) {
  await page.waitForSelector("#aiHubInput");
  await page.waitForFunction(()=>!document.documentElement.classList.contains("is-switching-view"));
  await page.evaluate(async()=>{
    for (const id of ["seasonalStarfield","seasonalAuroraTopGlow"]) {
      const el=document.getElementById(id);
      if (!el.getClientRects().length || getComputedStyle(el).visibility==="hidden") throw Error("Missing "+id);
      const motion=el.querySelector("canvas").getAnimations()[0];
      if (!motion || motion.playState!=="running") throw Error("Paused "+id);
      await motion.ready;
      const t=motion.currentTime;
      for(let i=0;i<10 && !(motion.currentTime>t);i++) await new Promise(r=>setTimeout(r,50));
      if (!(motion.currentTime>t)) throw Error("Frozen "+[id,t,motion.currentTime,motion.playState,motion.animationName,document.documentElement.className]);
    }
    const css=getComputedStyle(document.querySelector(".ai-hub-shell"));
    if(!css.backgroundColor.startsWith("rgba(") || !(css.backdropFilter || css.webkitBackdropFilter || "").includes("blur(2px)")) {
      throw Error("AI glass "+css.backgroundColor+" "+(css.backdropFilter||css.webkitBackdropFilter));
    }
    for (const text of ["yarınki koşuyu eklesene", "Yarın koşu rutinimi ekle", "Bugünkü yüzme rutinimi uygun saate ekle"]) {
      if (WeekPlan.command(text).calendarPlan?.op!=="routine") throw Error("Missing routine intent: "+text);
    }
    for (const text of ["Otomasyon nasıl kurulur?", "Zinciri kırma nedir?", "koşuyu yarına at", "Yarınki rutinlerim neler?", "Yarın koşu rutinimi ekleme", "Yarın koşu rutinimi ekle?"]) {
      if (WeekPlan.command(text).calendarPlan) throw Error("Unwanted calendar write: "+text);
    }
    const prompt = WeekPlan.command("yıl dönümü eklemek istiyorum").calendarPlan;
    if (prompt?.op !== "annualPrompt" || prompt.kind !== "anniversary") throw Error("Missing anniversary prompt");
    const answer = WeekPlan.command("12 Haziran 11:15 Evlilik",prompt).calendarPlan;
    if (answer?.op!=="annual" || answer.time!=="11:15" || answer.title!=="Evlilik" || !answer.date.endsWith("-06-12")) throw Error("Annual reply");
    const birth=WeekPlan.command("15 Mayıs 10:30 Annemin doğum gününü ekle").calendarPlan;
    if (birth?.kind!=="birthday" || birth.time!=="10:30" || birth.title!=="Annemin doğum günü") throw Error("Birthday");
    if (WeekPlan.command("Her yıl 3 Mart sigorta yenileme ekle").calendarPlan?.time!=="09:00" ||
        WeekPlan.command("Yıl dönümü ekleme").calendarPlan || WeekPlan.command("Doğum günü nasıl eklenir?").calendarPlan) throw Error("Annual guard");
    const leap = {id:"b",source:"annual:birthday:leap",date:"2028-02-29",completed:true};
    const visible = Annual.range([leap],"2031-01-01","2032-12-31");
    if (visible.length!==2 || visible[0].date!=="2031-02-28" || visible[1].date!=="2032-02-29" || visible[0].completed || !leap.completed) throw Error("Year projection");
    const draft = WeekPlan.command("düne bir yıl dönümü oluştur Ford Son Binişimdi diye").calendarPlan;
    const timed = WeekPlan.command("saat 12.00",draft).calendarPlan;
    const untimed = WeekPlan.command("saat önemli değil tüm günde olur dün tarihine Ford Son Binişim diye",draft).calendarPlan;
    const yesterday = DateUtils.toLocalDateStr(DateUtils.addDays(new Date(),-1));
    if (draft?.startDate!==yesterday || timed?.title!=="Ford Son Binişimdi" || timed.time!=="12:00" ||
        untimed?.title!=="Ford Son Binişim" || !untimed.allDay || untimed.time!=="" || untimed.startDate!==yesterday ||
        WeekPlan.command("vazgeç",draft).calendarPlan) throw Error("Lost anniversary context");
    const quick = "yarın agalarla keyif";
    if (TextUtils.quickType(quick,DateTimeParser.extract(quick),"note")!=="event" ||
        TextUtils.quickType("yarın not al",DateTimeParser.extract("yarın not al"),"event")!=="note" ||
        TextUtils.quickLabel("agalarla keyif","Geçirme")!=="Keyif") throw Error("Quick plan type or label");
    const controls = window.AuroraControls;
    const dialog = {op:"appControl",id:"drawer",label:"Karalamayi aç",confirm:true};
    if ((await controls.runDirect([dialog])).length !== 0) throw Error("Confirmation bypass");
    if ((await controls.runDirect([{...dialog,confirm:false,id:"desktop_quit_app"}]))[0] !== false) throw Error("Unknown control accepted");
    const sunday=new Date(2026,11,27);
    const plan=WeekPlan.suggest("Gelecek haftayı vize haftası olarak işaretle",sunday);
    if (plan?.date!=="2026-12-28" || plan.endDate!=="2027-01-03" || WeekPlan.dates({...plan,endDate:"2027-01-04"})) throw Error("Wrong year boundary");
    if (WeekPlan.suggest("Gelecek hafta salı final sınavı ekle") ||
        WeekPlan.suggest("Öbür hafta final haftası mı?") ||
        WeekPlan.suggest("Bu hafta final haftası, işaretleme")) throw Error("Unexpected week proposal");
  });
  await page.evaluate(()=>{
    const prompts = () => [...document.querySelectorAll("#aiHubSuggestions [data-starter]")].map(b=>b.dataset.starter);
    const first = prompts();
    document.querySelector("#aiRefreshSuggestions").click();
    const next = prompts();
    if (first.length!==5 || new Set([...first,...next]).size!==10) throw Error("Repeated prompts");
    const input=document.getElementById("aiHubInput");
    input.value="Gönderilmemiş metin";
    document.querySelector("#aiHubSuggestions [data-starter]").click();
    if (input.value!=="Gönderilmemiş metin" || AuroraAiHub.sending) throw Error("Lost draft");
    input.value="";
    const sample=document.createElement("div");
    AuroraAiHub.renderReply(sample,{_pending:true,content:"Düşünüyor"});
    if (sample.getAttribute("role")!=="status" || sample.querySelectorAll(".ai-pulse path").length!==3) throw Error("Missing status");
    AuroraAiHub.startNewChat();
    if (new Set([...next,...prompts()]).size!==10) throw Error("New chat repeated prompts");
  });
  const count = () => page.evaluate(()=>DataStore.getAllItems().filter(i=>i.title==="Final haftası" && !i.time && i.type==="event").length);
  const before=await count();
  await page.waitForSelector("#aiHubSessionList",{state:"attached"});
  await page.evaluate(async()=>{
    const hub = AuroraAiHub;
    await hub.loadSessions();
    const old = hub.sessions;
    const api = AuroraApi.ai.sessions;
    const original = {list:api.list,organize:api.organize};
    const sessions=["Fizik","Kimya"].map((title,i)=>({title,id:String(i),messageCount:2}));
    try {
      api.list=async()=>({ok:true,sessions});
      api.organize=async()=>({ok:true});
      await hub.loadSessions();
      hub.resetSelection(true);
      const rows=()=>document.querySelectorAll("#aiHubSessionList .ai-hub-session-btn");
      rows()[0].click();rows()[1].click();
      if (hub.selectedChats.size!==2) throw Error("Chat selection");
      await hub.changeChats("group",undefined,"Okul");
      if (!document.querySelector("#aiHubSessionList summary")?.textContent.includes("Okul")) throw Error("Chat grouping");
      await hub.changeChats("trash",["0","1"]);
      if (rows().length || !document.querySelector(".undo-chat")) throw Error("Chat trash");
      await hub.changeChats("restore",hub.undoChats);
      if (rows().length!==2 || sessions[0].groupName!=="Okul") throw Error("Chat restore");
    } finally {
      Object.assign(api,original);
      hub.sessions=old;
      hub.resetSelection();
    }
  });
  await page.fill("#aiHubInput","öbür haftam final haftası işaret o haftayı");
  await page.click("#aiHubSendBtn");
  const btn=page.locator('#aiHubMessages [data-week-start="2026-12-21"]').last();
  await btn.waitFor({state:"visible",timeout:5000});
  assert.match(await btn.innerText(),/21\.12\.2026.*27\.12\.2026/);
  assert.equal(await btn.getAttribute("data-saved"), "true");
  assert.equal(await count(),before+7);
  await page.evaluate(async()=>{
    const plan={...AuroraAiHub.messages.at(-1).actions[0],op:"addWeek"};
    if ((await DataStore.createWeek(plan))?.length!==0) throw Error("Duplicate week");
    for (const day of WeekPlan.dates(plan)) {
      if (DataStore.getItemsByDate(day).filter(i=>i.title===plan.title && !i.time).length!==1) throw Error("Missing day "+day);
    }
  });
  await btn.click();
  await page.waitForSelector("#view-calendar.is-active");
  assert.equal(await page.evaluate(()=>CalendarView.selectedDate),"2026-12-21");
  await page.click('.nav-item[data-view="aurora-ai"]');
  await page.waitForFunction(()=>!document.documentElement.classList.contains("is-switching-view"));
  assert.equal(await page.locator("#aiHubMessages .ai-hub-msg").last().evaluate(el=>getComputedStyle(el).animationName),"none");
  await page.fill("#aiHubInput","hepsini kaldır");
  await page.click("#aiHubSendBtn");
  await page.waitForFunction(()=>!AuroraAiHub.sending);
  assert.equal(await count(),before);
  assert.match(await page.locator("#aiHubMessages .ai-hub-msg").last().innerText(),/7 kaydı kaldırdım/);
  await page.click("#aiTitleTrigger");
  await page.fill("#aiTitleInput","İ");
  const narrowTitle=await page.locator("#aiTitleInput").boundingBox();
  await page.fill("#aiTitleInput","Final takvimi");
  const wideTitle=await page.locator("#aiTitleInput").boundingBox();
  assert(narrowTitle.width<18 && wideTitle.width>narrowTitle.width && wideTitle.x===narrowTitle.x);
  await page.press("#aiTitleInput","Enter");
  await page.waitForFunction(()=>document.querySelector("#aiHubChatTitle").textContent==="Final takvimi");
  assert(await page.evaluate(()=>window.calls.some(c=>c.cmd==="rename_chat_session" && c.args.id==="week")));
  await page.evaluate(()=>{
    const input=document.querySelector("#aiHubInput");
    const id=AuroraAiHub.activeSessionId;
    input.value="Taslak";
    AuroraAiHub.switchDraft("other");
    if(input.value) throw Error("Draft crossed sessions");
    AuroraAiHub.activeSessionId="other";
    AuroraAiHub.switchDraft(id);
    AuroraAiHub.activeSessionId=id;
    if(input.value!=="Taslak") throw Error("Draft lost");
    input.value="";
  });
}

async function checkSnow(page, reduced) {
  const counts = await page.evaluate(still => {
    const field = document.getElementById("seasonalStarfield");
    if (!field || getComputedStyle(field).pointerEvents !== "none") throw Error("Snow must be behind controls");
    let lastSize = 0, lastTime = Infinity;
    const result = [];
    for (const depth of ["far","mid","near","front"]) {
      const group = Array.from(field.querySelectorAll('[data-depth="'+depth+'"]'));
      if (!group.length) throw Error("Missing snow depth "+depth);
      const sizes = [], times = [];
      for (const flake of group) {
        const css = getComputedStyle(flake);
        const size = parseFloat(css.width);
        const duration = parseFloat(css.getPropertyValue("--fall"));
        if (!(size>lastSize && duration<lastTime && parseFloat(css.opacity)>0)) throw Error("Incorrect depth "+depth);
        const motions = flake.getAnimations().map(a=>a.animationName);
        if (still ? motions.length : !motions.includes("crystalFall") ||
          (depth!=="far" && !motions.includes("snowFlutter"))) throw Error("Snow motion "+depth+" "+motions);
        sizes.push(size);
        times.push(duration);
      }
      const example = group[0];
      if (!example.getContext("2d").getImageData(example.width/2,example.height/2,1,1).data[3]) throw Error("Blank snow");
      lastSize = Math.max(...sizes);
      lastTime = Math.min(...times);
      result.push(group.length);
    }
    return result;
  }, reduced);
  assert.ok(counts[0]>counts[1] && counts[1]>counts[2] && counts[2]>counts[3]);
  assert.ok(counts.reduce((sum,n)=>sum+n,0)<=80);
}

async function checkPanorama(page, dark) {
  await page.waitForFunction(mode=>document.getElementById("seasonalAuroraTopGlow")?.dataset.light===mode,
    dark ? "aurora" : "lake");
  const coverage = await page.evaluate(() => {
    const sky = document.getElementById("seasonalAuroraTopGlow");
    const crop = getComputedStyle(sky).backgroundPosition.split(",").pop().trim();
    return [...sky.querySelectorAll("canvas")].map(layer=>{
      const css = getComputedStyle(layer);
      const {width:w,height:h} = layer;
      const pixels = layer.getContext("2d").getImageData(0,0,w,h).data;
      let sky=0, water=0, shore=0;
      for(let y=0; y<h; y++) for(let x=0; x<w; x++) {
        if(pixels[(y*w+x)*4+3]<12) continue;
        if(y/h<.59) sky++;
        else if(y/h>=.685) water++;
        else shore++;
      }
      return {sky,water,shore,aligned:css.objectFit==="cover" && css.objectPosition===crop};
    });
  });
  assert.equal(coverage.length,3);
  for(const c of coverage) {
    assert.ok(c.aligned && !c.shore,JSON.stringify(c));
    assert.ok(dark ? c.sky>100 : c.sky===0 && c.water>50, JSON.stringify(c));
  }
}

async function checkChainLayout(browser) {
  const page = await browser.newPage({locale:"tr-TR",reducedMotion:"reduce",isMobile:true,hasTouch:true});
  const errors = [];
  page.on("pageerror", e=>errors.push(e.message));
  await page.route("**/*", route=>{
    const url = new URL(route.request().url());
    if (url.origin !== "http://127.0.0.1:4173") return route.abort();
    return url.pathname==="/index.html" ? route.fulfill({path:"ui/index.html"}) : route.continue();
  });
  await page.addInitScript(()=>{
    window.__AURORA_PRELOAD__={userSettings:{lastView:"home"},items:[]};
    localStorage.setItem("aurora.habitChains.v1", JSON.stringify([
      {title:"İ".repeat(70),mask:127}, {title:"Akşam yürüyüşü",mask:31}
    ]));
  });
  await page.goto("http://127.0.0.1:4173/index.html#home");
  await page.waitForSelector("#chainList .chain-row",{timeout:6000});
  await page.click("#habitChains button[aria-controls]");
  await page.evaluate(()=>document.fonts.ready);
  for (const theme of ["light","dark"]) {
    await page.evaluate(t=>ThemeManager.apply(t),theme);
    for (const width of [320,390,430,768,1024,1440]) {
      await page.setViewportSize({width,height:900});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const issues=await page.evaluate(()=>{
        const card=document.querySelector("#habitChains");
        const rect=card.getBoundingClientRect();
        const issues=[];
        if (rect.width<1 || rect.left < -1 || rect.right > innerWidth+1)
          issues.push(["bounds",rect.left,rect.right,innerWidth]);
        for (const el of card.querySelectorAll(".chain-row,.chain-week,button,strong,fieldset,.chain-actions")) {
          if (el.scrollWidth>el.clientWidth+2) issues.push([el.tagName,el.className,el.scrollWidth,el.clientWidth]);
        }
        for (const week of card.querySelectorAll(".chain-week")) {
          for (const face of week.querySelectorAll("label span")) {
            const rect=face.getBoundingClientRect();
            if (rect.width < week.clientWidth/7-6 || rect.height < 39 || face.scrollWidth>face.clientWidth+1)
              issues.push(["collapsed day",face.textContent,rect.width,rect.height]);
          }
          const cells=[...week.children].map(el=>el.getBoundingClientRect());
          if (cells.length!==7 || cells.some((b,i)=>i && b.left<cells[i-1].right-1)) issues.push(["week"]);
        }
        return issues;
      });
      console.log("Chain layout",theme,width,JSON.stringify(issues));
      assert.deepEqual(issues,[]);
      if (width===390) await page.locator("#habitChains").screenshot({path:"desktop-chain-"+theme+".png",animations:"disabled"});
    }
  }
  assert.deepEqual(errors,[]);
  await page.close();
}

async function run(browser) {
  const page = await browser.newPage({ viewport: { width: 1428, height: 969 }, locale: "tr-TR" });
  const media = await page.context().newCDPSession(page);
  const emulate = contrast => media.send("Emulation.setEmulatedMedia", {features: [
    {name:"prefers-reduced-transparency",value:"reduce"},
    {name:"prefers-contrast",value:contrast},
    {name:"prefers-reduced-motion",value:"reduce"}
  ]});
  await emulate("no-preference");
  await page.clock.setFixedTime(new Date(2026,11,16,10));
  page.on("pageerror", error => console.error(error.message));
  await page.route("**/*", route => route.request().url().startsWith("http://127.0.0.1:4173/")
    ? route.continue() : route.abort());
  await page.addInitScript(() => {
    window.calls = [];
    window.__AURORA_PRELOAD__ = { userSettings: {theme:"dark",lastView:"calendar"}, items:[] };
    window.nativeEvents = {};
    window.__TAURI__ = { event: {listen:async (name,fn)=>{window.nativeEvents[name]=fn;}}, core: { invoke: async (cmd, args) => {
      window.calls.push({cmd, args});
      if (cmd === "rename_chat_session") return {ok:true,id:args.id,title:args.title};
      if (cmd === "create_chat_session") return {ok:true,session:{id:"week",title:args.title}};
      if (cmd === "ai_chat") {
        if (args.payload.undoLast) return {reply:"7 kaydı kaldırdım",actions:[],added:[],removed:window.createdDays.map(i=>i.id)};
        const week=args.payload.calendarPlan;
        window.savedWeek=true;
        window.createdDays=WeekPlan.dates(week).map(date=>({date,id:"day_"+date,type:"event",title:week.title}));
        return {reply:"Hafta kaydedildi",actions:[{...week,op:"savedWeek"}],added:window.createdDays,removed:[]};
      }
      if (cmd === "create_week") {
        if (window.savedWeek) return {items:[]};
        window.savedWeek=true;
        return {items:WeekPlan.dates(args.week).map(date=>({date,id:"day_"+date,type:"event",title:args.week.title}))};
      }
      if (cmd === "create_item" || cmd === "update_item") {
        if (window.rejectChain) return null;
        if (window.delayChain) await new Promise(resolve => {window.commitChain = resolve;});
        if (args.item.completeHabit) {
          const original = DataStore.getItemById(args.id);
          return {item:{...original,completed:true}};
        }
        return {item:args.item};
      }
      if (cmd === "desktop_quit_app") return true;
      if (cmd === "desktop_get_status") return {version:"3.2.3", autoUpdateCheck:true};
      if (cmd === "desktop_check_updates") {
        await new Promise(resolve => {window.finishCheck=resolve});
        return {ok:true, hasUpdate:true, latestVersion:"3.2.4", currentVersion:"3.2.3",
        notes:"Takvim düzeltmeleri", htmlUrl:"https://github.com/kurucaberk/aurora/releases/tag/v3.2.4",
        assetName:"Aurora.exe",assetSize:10000000,downloadUrl:"https://github.com/kurucaberk/aurora/releases/download/v3.2.4/Aurora.exe"};
      }
      if (cmd === "desktop_open_external_url") return true;
      if (cmd === "desktop_prepare_update") {
        await new Promise(resolve => {window.finishPrepare=resolve});
        return {ok:true, pending:true};
      }
      if (cmd === "desktop_set_pref") return {ok:true, value:args.value};
      return null;
    }}};
  });
  await page.goto("http://127.0.0.1:4173/index.html#calendar");
  await page.waitForSelector("#calendarGrid .cal-day-cell", {timeout:10000});
  await page.waitForSelector("#auroraTitlebar", {timeout:5000});
  await page.evaluate(() => document.fonts.ready);
  const surfaces = () => page.evaluate(() => {
    const style = selector => getComputedStyle(document.querySelector(selector));
    return ["#auroraTitlebar", ".calendar-board", "#dayDetailPanel"].map(selector => {
      const css = style(selector);
      return [css.backgroundColor, css.backdropFilter];
    });
  });
  const checkGlass = async () => {
    const scene = await page.locator("#seasonalAuroraTopGlow").evaluate(el => {
      const {backgroundImage, backgroundSize, backgroundPosition} = getComputedStyle(el);
      return {image:backgroundImage, size:backgroundSize, position:backgroundPosition,
        dark:document.documentElement.dataset.theme === "dark"};
    });
    assert.match(scene.image, /^linear-gradient\(rgba\(0, 0, 0, 0\.14\)/);
    assert.ok(scene.image.includes(scene.dark ? "aurora-night.webp" : "polar-morning.webp"));
    assert.equal(scene.size.split(", ").at(-1), "cover");
    assert.equal(scene.position.split(", ").at(-1), "50% 54%");
    await checkPanorama(page,scene.dark);
    const focusTest = await page.evaluate(()=>{
      const ui = window.__AURORA_DESKTOP_CTX__;
      const sample = () => [".sidebar",".calendar-board","#dayDetailPanel",".calendar-weekdays",".detail-panel-header"].map(selector=>{
        const el=document.querySelector(selector);
        const css=getComputedStyle(el);
        return [css.background,css.backdropFilter,css.filter,css.boxShadow,css.opacity];
      });
      const before=sample();
      ui.setSleepState(true);
      const idle=ui.isSleeping && !document.documentElement.classList.contains("desktop-sleeping");
      const after=sample();
      ui.setSleepState(false);
      return {before,after,idle};
    });
    assert(focusTest.idle);
    assert.deepEqual(focusTest.after,focusTest.before);
    const values = await surfaces();
    console.log("Surfaces", values);
    for (const [color, filter] of values) {
      assert.match(color, /^rgba\(.*0\.[1-7]\d*\)$/);
      assert.match(filter, /blur/);
    }
  };
  await checkGlass();
  await checkSnow(page,true);
  assert.equal(await page.locator(".sidebar").evaluate(el => getComputedStyle(el).backgroundColor), "rgba(0, 0, 0, 0)");
  assert(await page.evaluate(()=>{
    CommandPalette.open();
    CommandPalette.close();
    const gap = parseFloat(getComputedStyle(document.querySelector(".tb-nav-history")).columnGap);
    return gap>=8 && document.getElementById("cmdOverlay").classList.contains("is-hidden");
  }),"History spacing and reduced motion");
  const measureButton = () => page.locator("#tbUpdate").evaluate(btn => {
    const r = btn.getBoundingClientRect();
    const icon = btn.firstElementChild.getBoundingClientRect();
    const compact = !btn.querySelector("span").offsetWidth;
    if (Math.abs(icon.y+icon.height/2-r.y-r.height/2)>1 ||
        (compact && Math.abs(icon.x+icon.width/2-r.x-r.width/2)>1)) throw Error("Off-centre update icon");
    if (btn.scrollWidth>btn.clientWidth+1) throw Error("Update label overflow");
    return [r.x,r.y,r.width,r.height,document.querySelector("#tbPomoBtn").getBoundingClientRect().x];
  });
  await page.waitForFunction(()=>!!window.finishCheck, null, {timeout:8500});
  await page.waitForSelector("#tbUpdate .inline-spinner");
  const busy = await measureButton();
  await page.setViewportSize({width:1600,height:969});
  const wideBusy = await measureButton();
  await page.evaluate(()=>window.finishCheck());
  await page.waitForSelector("#auroraUpdateModalBackdrop");
  assert.deepEqual(await measureButton(),wideBusy);
  await page.setViewportSize({width:1428,height:969});
  assert.deepEqual(await measureButton(),busy);
  assert.equal(await page.locator("#auroraUpdateModalBackdrop .desktop-update-notes").innerText(),
    "Hata düzeltmeleri ve iyileştirmeler. Daha fazla detay için v3.2.4 sürüm notlarına bak.");
  assert.equal(await page.evaluate(()=>document.activeElement.id),"updModalLaterBtn");
  assert.equal(await page.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle),"none");
  await page.click("#updModalGithubBtn");
  assert.equal(await page.evaluate(() => window.calls.find(c=>c.cmd==="desktop_open_external_url")?.args.url),
    "https://github.com/kurucaberk/aurora/releases/tag/v3.2.4");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#auroraUpdateModalBackdrop",{state:"detached"});
  await page.click("#tbUpdate");
  await page.click("#updModalCloseBtn");
  await page.click("#tbUpdate");
  assert.equal(await page.locator("#updModalInstallBtn").count(), 1);
  assert.equal(await page.locator("#updModalLaterBtn").count(), 1);
  assert.doesNotMatch(await page.locator(".upd-modal-desc").textContent(), /20 saniye/);
  assert.match(await page.locator("#updDownloadStatus").textContent(), /10 MB · Tahmini kurulum süresi/);
  assert.equal(await page.locator("#desktopInstallEstimate").textContent(), await page.locator("#updDownloadStatus").textContent());
  assert.deepEqual(await page.evaluate(()=> {
    const estimate=window.__AURORA_DESKTOP_CTX__.downloadEstimate;
    return [estimate(10000000,10),estimate(10000000,1),estimate(10000000,undefined),estimate(10000000,10,12)];
  }),["8 sn","1 dk 20 sn","","20 sn"]);
  assert.equal(await page.evaluate(() => window.calls.some(c => c.cmd === "desktop_prepare_update")), false);
  await page.click("#updModalLaterBtn");
  assert.equal(await page.locator("#auroraUpdateModalBackdrop").count(), 0);
  assert.equal(await page.evaluate(() => window.calls.some(c => c.cmd === "desktop_quit_app")), false);
  await page.click("#tbUpdate");
  await page.waitForSelector("#updModalInstallBtn", {timeout:3000});
  await page.click("#updModalInstallBtn");
  await page.waitForFunction(() => !!window.finishPrepare, null, {timeout:5000});
  await page.evaluate(()=>window.nativeEvents["aurora:update-progress"]({payload:{percent:0,received:0}}));
  // Native time progresses while the WebView delivers these events in one batch.
  await page.evaluate(()=>window.nativeEvents["aurora:update-progress"]({payload:{percent:25,received:2500000,elapsedMs:500}}));
  assert.match(await page.locator("#updDownloadStatus").innerText(),/%25 · 5 MB\/sn · .*2 sn kaldı/);
  assert.equal(await page.locator("#desktopInstallEstimate").textContent(),await page.locator("#updDownloadStatus").textContent());
  assert.equal(await page.locator("#updDownloadProgress").evaluate(el=>el.value),25);
  assert.equal(await page.locator("#tbUpdate .inline-spinner").isVisible(),false);
  assert.equal(await page.locator("#tbUpdate span").innerText(),"%25");
  assert.deepEqual(await page.locator("#tbUpdate").evaluate(btn=>{
    const r=btn.getBoundingClientRect();
    const label=btn.querySelector("span").getBoundingClientRect();
    if (Math.abs(label.y+label.height/2-r.y-r.height/2)>1 || btn.scrollWidth>btn.clientWidth+1)
      throw Error("Progress label outside compact button");
    return [r.x,r.y,r.width,r.height];
  }),busy.slice(0,4));
  await page.click("#updModalLaterBtn");
  await page.click("#tbUpdate");
  assert.match(await page.locator("#tbUpdate").getAttribute("title"), /indiriliyor/);
  // Edits may begin after approval, even on a tab that is now hidden.
  await page.evaluate(() => {
    document.getElementById("noteContentInput").value = "Taslak";
    window.nativeEvents["aurora:update-progress"]({payload:{percent:99,received:10000000,elapsedMs:2000}});
    window.nativeEvents["aurora:update-progress"]({payload:{percent:100,received:10000000,elapsedMs:3000}});
    if(JSON.parse(localStorage.getItem("aurora_transfer_v1")).rate!==40) throw Error("Measured rate includes verification");
    window.finishPrepare();
  });
  await page.waitForFunction(()=>document.querySelector("#tbUpdate").getAttribute("aria-busy")==="false");
  assert.match(await page.locator("#tbUpdate").getAttribute("title"), /Notlar/);
  assert.equal(await page.locator("#tbUpdate span").textContent(), "Devam et");
  assert.equal(await page.evaluate(()=>window.calls.some(c=>c.cmd==="desktop_quit_app")),false);
  await page.evaluate(() => {
    document.getElementById("noteContentInput").value = "";
    document.getElementById("quickPlanInput").value = "Yarın 14.00";
  });
  await page.click("#tbUpdate");
  await page.focus("#calItemTitle");
  const calls = await page.evaluate(() => window.calls.filter(c => /prepare_update|download_update/.test(c.cmd)));
  assert.equal(calls.length,1);
  assert.equal(calls[0].args.automatic,false);
  assert.equal(calls[0].args.relaunch, true);
  assert.deepEqual(await measureButton(),busy);
  await page.waitForFunction(() => window.calls.some(c => c.cmd === "desktop_quit_app"), null, {timeout:8000});
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("aurora_update_resume_v1")).quickDraft), "Yarın 14.00");
  assert.equal(await page.evaluate(()=>window.calls.filter(c=>c.cmd==="desktop_prepare_update").length),1);
  for (const width of [1310,1360,1428,1531,1920]) {
    await page.setViewportSize({width, height:width === 1360 ? 870 : 969});
    const blocked = await page.evaluate(() => {
      const items = document.querySelectorAll(".sidebar .nav-item,#northAdd,#cmdPaletteBtn,#tbUpdate,#tbBackBtn,#tbForwardBtn,.tb-win-btn");
      return [...items].filter(el => {
        const r = el.getBoundingClientRect();
        if (!r.width || el.disabled) return false;
        return !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }).map(el => el.id || el.dataset.view || el.className);
    });
    console.log("Width",width,"covered buttons",blocked);
    assert.deepEqual(blocked, []);
    assert.ok(await page.locator("#northAdd").evaluate(el => el.offsetWidth > 90));
    if (width === 1428) await page.screenshot({path:"desktop-night.png"});
  }
  async function checkWindowTiles() {
    for (const id of ["tbMinBtn", "tbMaxBtn", "tbCloseBtn"]) {
      const button = page.locator("#" + id);
      const initial = await button.boundingBox();
      await button.hover();
      assert.deepEqual(await button.boundingBox(), initial);
      const tile = await button.evaluate(btn=>{
        const box = getComputedStyle(btn,"::before");
        const target = btn.getBoundingClientRect();
        const icon = btn.querySelector("svg").getBoundingClientRect();
        return {
          width:parseFloat(box.width), height:parseFloat(box.height),
          opacity:box.opacity, radius:parseFloat(box.borderRadius),
          centered:Math.abs(target.x+target.width/2-icon.x-icon.width/2)<1 &&
            Math.abs(target.y+target.height/2-icon.y-icon.height/2)<1,
          fullGlow:btn.hasAttribute("data-glint") || getComputedStyle(btn).boxShadow!=="none"
        };
      });
      assert.ok(tile.centered && !tile.fullGlow && tile.opacity==="1" &&
        tile.width===tile.height && tile.width<=32 && tile.width>=24 &&
        tile.radius===9, id+" "+JSON.stringify(tile));
    }
    await page.mouse.move(5,120);
  }
  await checkWindowTiles();
  const drawer = page.locator("#auroraWorkspaceDrawer");
  const today = page.locator("#calendarGrid [aria-current=date] .cal-today-ring");
  assert.equal(await today.count(), 1);
  assert.equal(await today.evaluate(el => getComputedStyle(el).animationName), "none");
  await media.send("Emulation.setEmulatedMedia", {features: []});
  await page.waitForFunction(() => getComputedStyle(document.querySelector(".cal-today-ring")).animationName === "auroraToday");
  await checkSnow(page,false);
  await page.evaluate(async()=>{
    const button=document.querySelector("#tbPomoBtn");
    const icon=button.querySelector("svg").getBoundingClientRect();
    const clock=document.querySelector("#tbPomoBtnText").getBoundingClientRect();
    const bounds=button.getBoundingClientRect();
    if(Math.abs(icon.left-bounds.left-(bounds.right-clock.right))>2||clock.right>bounds.right)throw Error("Timer centering");
    const pop=document.querySelector("#tbPomoPopover");
    for (const open of [true,false,true,false]) {
      button.click();
      if (!pop.getAnimations().length || pop.classList.contains("is-hidden") ||
          button.getAttribute("aria-expanded")!==String(open)) throw Error("Focus motion "+open);
    }
    await Promise.all(pop.getAnimations().map(a=>a.finished));
    if (!pop.classList.contains("is-hidden")) throw Error("Focus did not close");
    const date="2026-12-16",prev="2026-12-15";
    const data = [
      {date:prev,time:"23:30",title:"Önceki gün",durationMin:90},
      {date,time:"09:00",title:"Ödev",durationMin:60},
      {date,time:"09:30",title:"Ders",durationMin:90},
      {date,time:"12:00",title:"Tamam",completed:true},
      {date,time:"",title:"Tüm gün"}
    ];
    const day=DayPlan.analyze(data,date,prev,0,780,555,25);
    if(day.occupied!==180 || day.available!==120 || day.immediate || day.conflicts.length!==1 ||
       day.slots[0]!==660 || day.notes[0]!=="Tüm gün") throw Error("Day planner "+JSON.stringify(day));
    const originalDay=CalendarView.selectedDate;
    CalendarView.focusDate("2020-12-26");
    if ($("calItemType").value!=="anniversary" || !$("calItemType").querySelector('[value="event"]').disabled) throw Error("Past day guard");
    $("calItemTitle").value="Ford Son Binişim";
    $("calItemForm").requestSubmit();
    const instance = year=>DataStore.getItemsByDate(year+"-12-26").find(i=>i.title==="Ford Son Binişim");
    if (instance(2019) || Annual.displayTitle(instance(2021))!=="Ford Son Binişim · 1. senesi" ||
        Annual.displayTitle(instance(2022))!=="Ford Son Binişim · 2. senesi" || instance(2020).id!==instance(2021).id) throw Error("Past anniversary");
    for (const [year, label] of [[2020,"Başlangıç"],[2021,"1. senesi"],[2022,"2. senesi"]]) {
      CalendarView.focusDate(year+"-12-26");
      const cell = document.querySelector("#calendarGrid .cal-day-cell.is-selected");
      const card = document.querySelector("#dayDetailPanel .day-item-card.is-anniversary");
      if (!cell?.querySelector(".cal-pill.is-anniversary") || !cell.getAttribute("aria-label").includes("Yıl dönümü") ||
          card?.querySelector(".anniversary-year")?.textContent!==label ||
          card.querySelector(".type-pill-event") || !card.querySelector(".type-pill.is-anniversary")) throw Error("Anniversary marker "+year);
    }
    CalendarView.focusDate("2020-12-26");
    CalendarView.renderDetail();
    const anniversaryCard = document.querySelector("#calDayItemsList .day-item-card.is-anniversary");
    const restingStyle = () => [getComputedStyle(anniversaryCard).opacity,
      getComputedStyle(anniversaryCard.querySelector(".day-item-title")).fontStyle].join("/");
    if (!anniversaryCard?.querySelector(".time-passed-badge") || restingStyle() !== "0.5/italic") {
      throw Error("Missing past-date styling");
    }
    const dayList = document.querySelector("#calDayItemsList");
    for (const animation of CalendarView._dayMotions || []) {
      if (animation.effect.getTiming().iterations!==1) throw Error("Day transition repeated");
      for(const t of [0,.5,.99,1]){
        animation.currentTime=animation.effect.getTiming().duration*t;
        if (restingStyle()!=="0.5/italic" || getComputedStyle(dayList).opacity!=="1") throw Error("Day style changed during transition");
      }
      animation.finish();
    }
    if (getComputedStyle(dayList).transform!=="none" || getComputedStyle(dayList).opacity!=="1") throw Error("Day list did not settle");
    DataStore.deleteItem(instance(2020).id);
    CalendarView.focusDate(originalDay);
    const kind=document.querySelector("#calItemType");
    for (const type of ["birthday","anniversary","reminder","event"]) {
      kind.value=type;
      kind.dispatchEvent(new Event("change",{bubbles:true}));
      const annual=type!=="event";
      if (kind.value!==type || document.querySelector("#calAnnualHint").hidden===annual ||
          Boolean(document.querySelector("#calItemDate").min)===annual) throw Error("Annual form "+type);
    }
    const logo=getComputedStyle(document.querySelector(".tb-logo"));
    if (logo.boxShadow!=="none" || logo.borderTopWidth!=="0px") throw Error("Framed logo");
  });
  await page.locator("#calItemType").click();
  await page.locator("#auroraPicker[role=listbox]").waitFor();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  assert.equal(await page.inputValue("#calItemType"),"reminder");
  await page.locator("#calItemType").press("Space");
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  assert.equal(await page.inputValue("#calItemType"),"event");
  await page.click("#calItemTime");
  await page.locator(".pastel-picker-time").waitFor();
  await page.evaluate(()=>{
    const picker=document.querySelector("#auroraPicker");
    const p=picker.getBoundingClientRect(), anchor=document.querySelector("#calItemTime").getBoundingClientRect();
    const top=Math.max(...["#auroraTitlebar",".sidebar"].map(s=>document.querySelector(s).getBoundingClientRect().bottom));
    if (p.top<top || p.bottom>innerHeight || p.right>innerWidth || p.left<0 || (p.top<anchor.bottom && p.bottom>anchor.top))
      throw Error("Clipped picker "+JSON.stringify([top,p,anchor]));
    if (getComputedStyle(picker).backdropFilter==="none") throw Error("No glass on time picker");
  });
  await page.keyboard.press("Escape");
  await page.waitForSelector(".pastel-picker-time",{state:"hidden"});
  // Exercise the packaged search UI with motion enabled, including the first frame.
  await page.locator("#cmdPaletteBtn").click({trial:true});
  await page.evaluate(()=>{
    document.getElementById("cmdPaletteBtn").addEventListener("click",()=>{
      const overlay=document.getElementById("cmdOverlay");
      const dialog=document.getElementById("cmdDialog");
      window.firstSearchPaint=[document.activeElement.id,getComputedStyle(dialog).backgroundColor,
        getComputedStyle(dialog).backdropFilter,overlay.getAnimations().length,dialog.getAnimations().length];
    },{once:true});
  });
  await page.locator("#cmdPaletteBtn").click();
  const search = () => page.evaluate(() => {
    const overlay = document.getElementById("cmdOverlay");
    const dialog = document.getElementById("cmdDialog");
    const field = document.getElementById("cmdInput");
    const css = getComputedStyle(dialog);
    return {active:document.activeElement === field, outline:getComputedStyle(field).outlineStyle,
      stable:[overlay,dialog].every(el=>getComputedStyle(el).opacity==="1" && !el.getAnimations().length),
      filter:css.backdropFilter, color:css.backgroundColor};
  });
  const first = await search();
  assert.ok(first.active && first.stable && first.outline==="none", JSON.stringify(first));
  assert.match(first.color,/^rgba\(/);
  assert.match(first.filter,/blur/);
  assert.deepEqual(await page.evaluate(()=>window.firstSearchPaint),
    ["cmdInput",first.color,first.filter,0,0]);
  const trigger = page.locator("#cmdPaletteBtn");
  assert.equal(await trigger.getAttribute("aria-expanded"),"true");
  assert.notEqual(await trigger.evaluate(n=>getComputedStyle(n).boxShadow),"none");
  const rect = await trigger.boundingBox();
  await page.mouse.click(rect.x+rect.width/2,rect.y+rect.height/2);
  await page.waitForSelector("#cmdOverlay.is-hidden",{state:"attached",timeout:1000});
  assert.equal(await trigger.getAttribute("aria-expanded"),"false");
  await trigger.click();
  await page.screenshot({path:"desktop-search.png"});
  await page.keyboard.type("Takvim");
  await page.waitForTimeout(300);
  assert.deepEqual(await search(),first);
  assert(await page.evaluate(()=>{
    CommandPalette.close();
    const overlay = document.getElementById("cmdOverlay");
    return overlay.inert && !overlay.classList.contains("is-hidden") &&
      document.getElementById("cmdDialog").getAnimations().length>0;
  }),"Closing search must be inert but animate out");
  await page.keyboard.press("Control+k");
  await page.waitForTimeout(220);
  assert.ok((await search()).active);
  assert.equal((await search()).outline,"none");
  await page.keyboard.press("Escape");
  await page.waitForSelector("#cmdOverlay.is-hidden",{state:"attached",timeout:1000});
  await page.click("#tbDrawerBtn");
  await drawer.waitFor({state:"visible"});
  await page.waitForFunction(() => getComputedStyle(document.querySelector("#auroraWorkspaceDrawer")).opacity === "1");
  assert(await drawer.evaluate(el => {
    const hasAlpha = node => /^rgba\(.*0\.\d+\)$/.test(getComputedStyle(node).backgroundColor);
    return getComputedStyle(el).backdropFilter.includes("blur") && hasAlpha(el) &&
      [".drawer-top-controls",".drawer-composer",".drawer-footer-extras",".drawer-search-input"].every(s => hasAlpha(el.querySelector(s)));
  }), "Drawer uses one glass layer and translucent controls");
  await page.screenshot({path:"desktop-drawer.png"});
  assert(await drawer.evaluate(el => {
    el.querySelector("#drawerCloseBtn").click();
    return el.inert && getComputedStyle(el).visibility === "visible" &&
      el.getAnimations().some(a => a.transitionProperty === "transform");
  }), "The closing drawer remains visible during its exit");
  await drawer.waitFor({state:"hidden",timeout:1500});
  await page.click("#tbDrawerBtn");
  await page.click("#tbDrawerBtn");
  await page.click("#tbDrawerBtn");
  await page.waitForFunction(() => !document.querySelector("#auroraWorkspaceDrawer").inert &&
    getComputedStyle(document.querySelector("#auroraWorkspaceDrawer")).opacity === "1");
  await page.click("#drawerCloseBtn");
  await drawer.waitFor({state:"hidden",timeout:1500});
  await emulate("no-preference");
  await page.click('[data-cal-mode="timeline"]');
  await page.waitForSelector("#calTlTrack");
  assert(await page.evaluate(()=>{
    const rows = document.querySelectorAll(".cal-tl-hour-row");
    const lines = document.querySelectorAll(".cal-tl-gridline");
    return rows.length===24 && Array.from(rows).every((row,i)=>{
      const label=row.firstElementChild.getBoundingClientRect();
      const line=lines[i].getBoundingClientRect();
      return getComputedStyle(row).backgroundColor==="rgba(0, 0, 0, 0)" &&
        Math.abs(label.y+label.height/2-line.y)<1 && label.right<=line.x-8;
    });
  }),"Hour labels must align without an opaque strip");
  await page.click('[data-cal-mode="month"]');
  await page.evaluate(() => document.documentElement.removeAttribute("data-theme"));
  await page.waitForTimeout(350);
  await checkGlass();
  await checkWindowTiles();
  await checkSnow(page,true);
  await page.screenshot({path:"desktop-morning.png"});
  await media.send("Emulation.setEmulatedMedia", {features: []});
  await page.evaluate(async()=>{
    Router.navigate("home");
    const studio=window.__AURORA_DESKTOP_CTX__.FocusStudio;
    studio.startBlock(25);
    document.querySelector("#focusNow").click();
    if(!studio.isOpen)throw Error("Focus opened then closed");
    studio.deadline=Date.now()+900000;
    studio.stop();
    await studio.write;
    studio.start();
    studio.deadline=Date.now()+600000;
    studio.stop();
    await studio.write;
    document.querySelector("#zenResetBtn").click();
    await studio.write;
    const writes=window.calls.filter(x=>x.cmd==="desktop_record_focus_minutes").slice(-3);
    if(writes.map(x=>x.args.minutes).join()!=="10,15,0"||new Set(writes.map(x=>x.args.session)).size!==1)throw Error("Focus session "+JSON.stringify(writes));
    studio.closePopover();
  });
  await page.evaluate(()=>Router.navigate("holidays"));
  await page.route("**/packs/v1/DE.json",route=>route.fulfill({path:require("node:path").join(__dirname,"fixtures","DE.json"),contentType:"application/json"}));
  await page.click("#regionManage");
  await page.click('[data-pack="DE"]');
  await page.waitForSelector('[data-mode="DE"]');
  assert.equal(await page.evaluate(()=>HolidayEngine.getHolidayForDate("2027-10-03")?.name),"Tag der Deutschen Einheit");
  await page.evaluate(()=>Router.navigate("holidays"));
  await page.waitForSelector(".holiday-card .holiday-leave-info");
  await page.evaluate(()=>{
    const card=document.querySelector(".holiday-card");
    const glass=getComputedStyle(card);
    if (glass.backgroundColor!==getComputedStyle(document.querySelector(".settings-card")).backgroundColor ||
        glass.backdropFilter==="none" || !glass.backgroundColor.includes("0.68")) throw Error("Holiday glass "+glass.backgroundColor+" "+glass.backdropFilter);
    if(card.querySelector(".holiday-card-title button"))throw Error("Unexpected title control");
    card.querySelector(".holiday-leave-info").style.maxWidth="10ch";
  });
  {
    const info=page.locator('.holiday-leave-info[role=button]').first();
    await info.hover();
    await page.waitForFunction(()=>document.querySelector('.holiday-leave-info[aria-expanded=true]'));
    await require("./control-style.cjs")(page);
    await page.mouse.move(1,1);
    await page.waitForFunction(()=>!document.querySelector('.holiday-leave-info[aria-expanded=true]'));
    await info.press("Enter");
    assert.equal(await info.getAttribute("aria-expanded"),"true");
    await info.press("Escape");
    assert.equal(await info.getAttribute("aria-expanded"),"false");
  }
  await page.evaluate(()=>Router.navigate("aurora-ai"));
  await checkWeekInChat(page);
  assert.deepEqual(await page.evaluate(()=>AuroraControls.runDirect([
    {op:"appControl",id:"chains",confirm:false}
  ])),[true]);
  assert(await page.locator("#habitChains").isVisible());
  await page.click("#habitChains button[aria-controls]");
  await page.fill("#chainForm input[placeholder]", "Kitap oku");
  await page.click("#chainForm button");
  assert.equal(await page.evaluate(()=>HabitChains.summary().remaining),1);
  const firstAction = "#chainList .chain-actions button:first-child";
  await page.evaluate(()=>{window.rejectChain=true;});
  await page.click(firstAction);
  await page.waitForFunction(()=>!document.querySelector("#chainList button").disabled);
  assert.equal(await page.evaluate(()=>DataStore.getAllItems().some(i=>i.title==="Kitap oku")),false);
  assert.equal(await page.locator("#chainList [aria-current]").getAttribute("data-state"),"Bugün");
  await page.evaluate(()=>{window.rejectChain=false; window.delayChain=true;});
  await page.locator(firstAction).evaluate(el=>{el.click(); el.click();});
  await page.waitForFunction(()=>!!window.commitChain);
  assert.equal(await page.locator("#chainList [aria-current]").getAttribute("data-state"),"Bugün");
  await page.evaluate(()=>{window.delayChain=false; window.commitChain();});
  await page.waitForSelector('#chainList [data-state="Tamamlandı"][aria-current]');
  assert.deepEqual(await page.evaluate(()=>{
    const events = DataStore.getItemsByDate(DateUtils.toLocalDateStr()).filter(i=>i.title==="Kitap oku");
    const result = [events.length,events[0].completed,HabitChains.summary().remaining];
    DataStore.updateItem(events[0].id,{completed:false});
    HomeView.renderTodayPlans();
    return [...result,document.querySelector("#chainList [aria-current]").dataset.state];
  }),[1,true,0,"Bugün"]);
  await page.click(firstAction);
  await page.waitForSelector('#chainList [data-state="Tamamlandı"][aria-current]');
  assert.equal(await page.evaluate(()=>DataStore.getAllItems().filter(i=>i.title==="Kitap oku").length),1);
  assert.deepEqual(await page.evaluate(()=>[
    HabitChains.score(127,[0,1,1,2,5],3),
    HabitChains.score(127,[0,1,2],4),
    HabitChains.score(31,[1,4],5)
  ]),[{current:3,best:3},{current:0,best:3},{current:2,best:2}]);

  await page.evaluate(() => document.getElementById("desktopPrefGlass").click());
  await page.waitForTimeout(350);
  assert.ok((await surfaces()).every(([,filter]) => filter === "none"));
  await page.evaluate(() => document.getElementById("desktopPrefGlass").click());
  await emulate("no-preference");
  const profile = page.locator('.sidebar-footer .nav-item[data-view=settings]');
  await profile.click();
  await page.waitForSelector("#view-settings.is-active");
  await page.mouse.move(2,2);
  await page.waitForTimeout(420);
  for (const theme of ["light", "dark"]) {
    await page.evaluate(t=>ThemeManager.apply(t),theme);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    assert.deepEqual(await profile.evaluate(el=>{
      const css=getComputedStyle(el);
      return [css.outlineStyle,css.boxShadow.includes("15px"),css.borderTopColor,el.hasAttribute("data-glint")];
    }),["none",true,"rgba(0, 0, 0, 0)",false]);
  }
  await profile.hover();
  await page.waitForFunction(()=>document.querySelector('.sidebar-footer [data-view=settings]').dataset.glint==="round");
  await emulate("more");
  await page.waitForTimeout(350);
  assert.ok((await surfaces()).every(([,filter]) => filter === "none"));
  assert.deepEqual(await page.evaluate(() => {
    const summary = (title, labels) => CalendarView.nextEventSummary({title,time:"11:00"},labels);
    return [summary("Ekip Haftalık Toplantısı"),summary("Uçuş"),summary("Akşam yemeği"),
      summary("Kahve",[{title:"Kahve",kind:"meetup"}]),summary("Uçak bileti al")];
  }),["Saat 11:00 · Toplantınız var — Ekip Haftalık Toplantısı","Saat 11:00 · Uçuşunuz var.",
    "Saat 11:00 · Akşam yemeğiniz var.","Saat 11:00 · Buluşmanız var — Kahve","Saat 11:00 · Uçak bileti al"]);
  await page.evaluate(async () => {
    const hub = AuroraAiHub;
    Router.navigate("aurora-ai");
    hub.startNewChat();
    const title = document.getElementById("aiHubChatTitle");
    const rename = () => {
      document.getElementById("aiTitleTrigger").click();
      document.getElementById("aiTitleInput").value = "xxx";
      hub.closeTitleEditor(false,true);
      if (title.textContent !== "xxx") throw Error("Temporary title");
    };
    rename();
    document.getElementById("aiHubNewChatBtn").click();
    if (hub.draftTitle || title.textContent !== "Yeni Sohbet") throw Error("New chat title leaked");
    rename();
    Router.navigate("home");
    if (hub.draftTitle || title.textContent !== "Yeni Sohbet") throw Error("Draft title survived exit");
    
  });
  const focusDate = await page.evaluate(() => {
    DayPlan.open(25);
    document.querySelector("#weekLoad button:nth-child(2)").click();
    const date = DayPlan.week()[1].date;
    document.querySelector("#planSlots button:last-child").click();
    return date;
  });
  await page.waitForSelector('#view-calendar[data-mode="timeline"] #calTimelinePane');
  assert.equal(await page.evaluate(() => CalendarView.selectedDate),focusDate);
  assert.equal(await page.getAttribute('[data-cal-mode="timeline"]','aria-selected'),'true');
    await page.evaluate(date=>{
      const node=document.createElement("div");
      const content="Takvim → **Günlük Akış**'tan aç. Ayarlar ve Notlar. Takvimci.";
      AuroraAiHub.renderReply(node,{role:"assistant",content,actions:[{op:"openDay",date}]});
      const buttons=[...node.querySelectorAll("button.ai-inline-route")];
      if (buttons.map(b=>b.dataset.viewTarget).join()!=="month,timeline,settings,notes") throw Error(node.innerHTML);
      buttons[0].click();
      if (CalendarView.viewMode!=="month") throw Error("Month navigation");
      buttons[1].click();
      if (CalendarView.viewMode!=="timeline" || CalendarView.selectedDate!==date) throw Error("Timeline target");
      const user=document.createElement("div");
      AuroraAiHub.renderReply(user,{role:"user",content});
      if (user.querySelector("button")) throw Error("User input became interactive");
    },focusDate);

}

(async () => {
  const browser = await chromium.launch({channel:"chrome"});
  try { await run(browser); await checkChainLayout(browser); } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
