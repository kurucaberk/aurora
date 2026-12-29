// Aurora Classic · common on-demand language and public holiday packs.
// The app pins immutable data, never executable translations or remote scripts.
const Regions = (() => {
  const catalog = {
  "TR": [
    "22b88fc4c3ab25810b41c055cc98af0f3274c29994b8d65224a64571011e963f",
    11
  ],
  "US": [
    "0e4f4fff441e0cf46a71f796fee0d97a6fca423658622d2aa075e3cba2c2dd5a",
    9
  ],
  "DE": [
    "5654bed871253f8eafd085a123bdbd82212047bf2be84c85794fe64408304abd",
    8
  ],
  "DE-BE": [
    "618bd19dbd6a9bfe45af5a1c8baeab75985200bdeee2279dc7ff48d5325c9de1",
    2
  ],
  "DE-BY": [
    "a7ca20f3b2303c0a394f73e430703ba99b9d42b90fb0f89398ce882b2f2b884c",
    3
  ],
  "GB-EAW": [
    "e56384993d54c30d484114be415c38638502134023d6198cbb5e605cf6291c52",
    7
  ],
  "en": [
    "a6442a35dc7b5325c79ddf0ef7a67e4d5fcdfa8971bfe12f0ab33b3e6359df50",
    29
  ]
};
  const labels = {
    TR:["Türkiye","Türkiye"],DE:["Almanya","Germany"],
    "DE-BE":["Berlin · Almanya","Berlin · Germany"],
    "DE-BY":["Bavyera · eyalet geneli","Bavaria · statewide"],
    US:["ABD · federal izin günleri","US · observed federal holidays"],
    "GB-EAW":["Birleşik Krallık · İngiltere ve Galler","UK · England and Wales"]
  };
  const key="aurora.regions.v1";
  const pending=new Map(), cache=new Map();
  let state={lang:"tr",countries:{},files:{}},busy=false;
  const en=()=>state.lang==="en" && cache.has("en");
  const msg=(tr,english)=>en()?english:tr;
  const known=id=>Object.prototype.hasOwnProperty.call(catalog,id);
  const path=id=>new URL("../packs/v1/"+id+".json",document.baseURI).href;
  const deps=id=>id.startsWith("DE-")?["DE",id]:[id];
  const activeFiles=()=>new Set(Object.keys(state.countries).flatMap(deps));

  async function verify(id,raw) {
    if (!known(id) || typeof raw!=="string" || raw.length>120000) throw Error("Invalid pack");
    const bytes=new TextEncoder().encode(raw);
    const digest=await crypto.subtle.digest("SHA-256",bytes);
    const hash=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
    if (hash!==catalog[id][0]) throw Error("Invalid checksum");
    const data=JSON.parse(raw);
    if(data.schema!==1 || data.id!==id || !(id==="en"?data.messages:data.years)) throw Error("Invalid format");
    return data;
  }

  const native=()=>!!window.__TAURI_INTERNALS__ && !!window.__TAURI__?.core?.invoke;
  async function obtain(id,raw) {
    if(!known(id)) throw Error("Unknown pack");
    if(native()){
      // WKWebView custom origins need not expose SubtleCrypto.
      raw=await window.__TAURI__.core.invoke("region_pack",{id,cached:raw??null});
      return [raw,JSON.parse(raw)];
    }
    if (raw===undefined) {
      const ctrl=new AbortController();
      const timeout=setTimeout(()=>ctrl.abort(),15000);
      try {
        const response=await fetch(path(id),{signal:ctrl.signal,credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",cache:"no-store"});
        if (!response.ok) throw Error("Pack unavailable");
        raw=await response.text();
      } finally {clearTimeout(timeout)}
    }
    return [raw,await verify(id,raw)];
  }
  function download(id) {
    if(cache.has(id))return Promise.resolve([state.files[id],cache.get(id)]);
    if(!pending.has(id))pending.set(id,obtain(id).finally(()=>pending.delete(id)));
    return pending.get(id);
  }

  function groups(year){
    const sources=new Map();
    for(const [id,mode] of Object.entries(state.countries)){
      for(const part of deps(id))sources.set(part, mode==="plan"||sources.get(part)==="plan"?"plan":"show");
    }
    const result=[];
    for(const [id,mode] of sources) {
      for(const [key,english,local,start,count=1,half=false] of cache.get(id)?.years?.[year]||[]){
        const name=(en()?english:local||english);
        const days=Array.from({length:count},(_,i)=>({
          date:DateUtils.toLocalDateStr(DateUtils.addDays(DateUtils.parseLocalDate(start),i)),
          type:i===0 && half?"half":"full"
        }));
        result.push({id:[id,key,start].join("-"),year,name,shortName:name,source:id,days,
          visibleOnly:mode==="show",suggestion:msg(name+" için plan yap","Plan for "+name)});
      }
    }
    return result.sort((a,b)=>a.days[0].date.localeCompare(b.days[0].date));
  }

  function text(value) {
    if(!en() || !value)return value;
    const dict=cache.get("en").messages;
    const norm=value.trim().replace(/\s+/g," ");
    let tr=Object.prototype.hasOwnProperty.call(dict,norm)?dict[norm]:"";
    if(!tr)tr=norm.replace(/^(\d+) gün kaldı$/,"$1 days left")
      .replace(/^(\d+) kayıt$/,"$1 items").replace(/^(\d+\/\d+) tamamlandı$/,"$1 complete")
      .replace(/^(\d+) kaldı · (\d+) kayıt$/,"$1 left · $2 items")
      .replace(/^Bugün (\d+) dk$/,"Today $1 min")
      .replace(/^(\d+) dk$/,"$1 min")
      .replace(/^(\d+) kayıt · (.+)$/,"$1 items · $2")
      .replace(/^Resmi Tatil: /,"Public holiday · ")
      .replace(/^(\d+(?:[,.]\d+)?) gün izinle (\d+) gün tatil$/,"$1 days off · $2-day break");
    return !tr || norm===tr ? value:value.replace(value.trim(),()=>tr);
  }
  // Preserve source labels so switching languages never reloads the window or discards drafts.
  const originals=new WeakMap();
  const skip="input,textarea,script,style,svg,code,pre,[contenteditable],.region-ui,.ai-hub-msg-text,#aiHubChatTitle,#aiTitleMeasure,.ai-hub-session-btn,.day-item-title,.day-item-content,.note-card-title,.note-card-content,.note-content,.note-title,.plan-mini-title,.cal-pill,.cal-upcoming-title,.tl-block-title,.chain-name,#liveClock,#greetingTitle";
  function translate(node){
    if(!node.isConnected)return;
    if(node.nodeType===3){
      if(!node.parentElement||!node.data.trim()||node.parentElement.closest(skip))return;
      const prev=originals.get(node);
      const source=prev?.out===node.data?prev.source:node.data;
      const out=text(source);
      if(out!==node.data){originals.set(node,{source,out});node.data=out;}
    }else if(node.nodeType===1){
      if(node.matches("style,script,svg,.region-ui")||node.closest(".region-ui"))return;
      for(const attr of ["placeholder","title","aria-label"]){
        const value=node.getAttribute(attr);
        if(!value)continue;
        const record=originals.get(node)||{};
        const source=record[attr]?.out===value?record[attr].source:value;
        const out=text(source);
        if(out!==value){record[attr]={source,out};originals.set(node,record);node.setAttribute(attr,out);}
      }
    }
  }
  function translateTree(root){
    translate(root);
    if(root.nodeType!==1 || root.closest(".region-ui,svg,script,style"))return;
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);
    while(walker.nextNode())translate(walker.currentNode);
  }
  const observer=new MutationObserver(records=>{
    const nodes=new Set();
    for(const r of records){
      if(r.type==="childList")r.addedNodes.forEach(n=>nodes.add(n));
      else nodes.add(r.target);
    }
    for(const node of nodes)if(!nodes.has(node.parentNode))translateTree(node);
  });

  const status=()=>document.getElementById("packStatus");
  function draw(){
    const panel=document.getElementById("regionPanel");
    const lang=en()?"en":"tr";
    const option=(id)=>'<button type="button" class="region-choice" data-language="'+id+'" aria-pressed="'+(lang===id)+'">'+
      (id==="tr"?"Türkçe":"English"+(cache.has("en")?"":" ↓ "+catalog.en[1]+" KB"))+'</button>';
    const cards=Object.entries(labels).map(([id,names])=>{
      const mode=state.countries[id];
      const size=deps(id).reduce((n,i)=>n+(cache.has(i)?0:catalog[i][1]),0);
      return '<div class="region-row"><div><strong>'+names[Number(en())]+'</strong><small>'+
        (mode?msg("Çevrimdışı kullanılabilir","Available offline"):size+" KB")+'</small></div><div class="region-actions">'+
        (mode?'<button type="button" class="region-choice" data-mode="'+id+'" aria-pressed="'+(mode==="plan")+'">'+
          (mode==="plan"?msg("İzin hesabına dahil","Count for leave"):msg("Yalnızca göster","Display only"))+'</button>':'')+
        '<button type="button" class="region-choice" data-pack="'+id+'">'+(mode?msg("Kaldır","Remove"):size?msg("İndir","Download"):msg("Ekle","Add"))+'</button></div></div>';
    }).join("");
    panel.innerHTML='<div class="region-heading"><h2>'+msg("Dil ve bölge","Language & region")+'</h2>'+option("tr")+option("en")+
      (cache.has("en")&&!en()?'<button type="button" class="region-choice" data-remove-en>English · Kaldır</button>':'')+
      '</div><p>'+msg("Yalnızca seçtiğin paketler indirilir. Türkçe uygulamanın varsayılan dilidir.","Only selected packs are downloaded. English is in preview. Some assistant responses and tools still use Turkish.")+'</p>'+
      '<details id="regionDetails"'+(panel.querySelector("details")?.open?" open":"")+'><summary>'+msg("Tatil takvimleri","Holiday calendars")+' · '+Object.keys(state.countries).length+'</summary><p>'+
      msg("2026–2035 · İlk takvim izin hesabına katılır. Diğerlerini ekledikten sonra modunu değiştirebilirsin. Kaldırmak kişisel planlarını silmez.","2026–2035 · Your first calendar counts towards leave. Toggle each additional calendar to include it. Removing it keeps your plans.")+
      '</p>'+cards+'<p>'+msg("Düzenli resmî tatillerdir. Yerel istisnalar ve sonradan ilan edilen tatiller değişebilir. Seyahatten önce tarihleri doğrula.","Recurring public holidays. Local exceptions and one-off closures may differ. Check dates before travel.")+'</p></details>'+
      '<div id="packStatus" role="status" aria-live="polite"></div>';
    document.getElementById("regionShortcut").textContent=en()?"English · TR":"Türkçe · EN";
    document.getElementById("regionManage").textContent=msg("Ülke veya bölge ekle","Add country or region");
  }

  function apply(){
    observer.disconnect();
    document.documentElement.lang=en()?"en":"tr";
    draw();
    DateUtils._fullDate=new Intl.DateTimeFormat(en()?"en-GB":"tr-TR",{day:"numeric",month:"long",year:"numeric"});
    DateUtils._weekday=new Intl.DateTimeFormat(en()?"en-GB":"tr-TR",{weekday:"long"});
    for(let m=0;m<12;m++)TR_MONTHS[m]=new Intl.DateTimeFormat(en()?"en-GB":"tr-TR",{month:"long"}).format(new Date(2026,m,1));
    HolidayEngine.dayMap.clear();
    HolidayEngine.groupsByYear.clear();
    HolidayEngine._bridges=new WeakMap();
    ViewScheduler.markDirty("home","holidays","calendar");
    if(typeof DayPlan!=="undefined" && Router.currentView==="home")DayPlan.render();
    translateTree(document.documentElement);
    if(en())observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["aria-label","title","placeholder"]});
  }

  async function select(button) {
    if(busy)return;
    busy=true;
    const panel=document.getElementById("regionPanel");
    panel.setAttribute("aria-busy","true");
    const id=button.dataset.pack;
    const next={lang:state.lang,countries:{...state.countries},files:{...state.files}};
    const data=new Map(cache);
    try{
      let needed=[];
      if(button.dataset.language){
        next.lang=button.dataset.language;
        if(next.lang==="en")needed=["en"];
      }else if(button.hasAttribute("data-remove-en")){
        delete next.files.en;data.delete("en");
      }else if(id){
        if(next.countries[id])delete next.countries[id];
        else {
          needed=deps(id);
          next.countries[id]=Object.keys(next.countries).length?"show":"plan";
        }
      }else if(button.dataset.mode){
        const code=button.dataset.mode;
        next.countries[code]=next.countries[code]==="plan"?"show":"plan";
      }
      if(needed.length)status().textContent=msg("İndiriliyor…","Downloading…");
      await Promise.all(needed.map(async code=>{
        const [raw,value]=await download(code);
        next.files[code]=raw;
        data.set(code,value);
      }));
      const keep=new Set(Object.keys(next.countries).flatMap(deps));
      for(const file of Object.keys(next.files))if(file!=="en"&&!keep.has(file)){
        delete next.files[file];data.delete(file);
      }
      localStorage.setItem(key,JSON.stringify(next));
      state=next;cache.clear();data.forEach((v,k)=>cache.set(k,v));
      apply();
      status().textContent=msg("Kaydedildi","Saved");
      const selector=["language","mode","pack"].find(name=>button.dataset[name]);
      if(selector)panel.querySelector("[data-"+selector+"='"+button.dataset[selector]+"']")?.focus({preventScroll:true});
    }catch(e){
      status().textContent=msg("Paket kaydedilemedi. Bağlantını ve depolama alanını kontrol edip tekrar dene.","Could not save pack. Check your connection and storage, then try again.");
    }finally{busy=false;panel.removeAttribute("aria-busy")}
  }

  async function init() {
    const panel=document.getElementById("regionPanel");
    if(!panel)return;
    function reveal(expand){
      Router.navigate("settings");
      if(expand)document.getElementById("regionDetails").open=true;
      requestAnimationFrame(()=>{panel.scrollIntoView({block:"start"});panel.querySelector(expand?"summary":"button").focus({preventScroll:true})});
    }
    document.getElementById("regionShortcut").onclick=()=>reveal(false);
    document.getElementById("regionManage").onclick=()=>reveal(true);
    draw();
    panel.setAttribute("aria-busy","true");
    let issue=false;
    try{
      const saved=JSON.parse(localStorage.getItem(key)||"null");
      if(saved){
        await Promise.all(Object.keys(saved.files||{}).filter(known).map(async id=>{
          try{
            const [raw,data]=await obtain(id,saved.files[id]);
            state.files[id]=raw;cache.set(id,data);
          }catch(_){issue=true}
        }));
        for(const [id,m] of Object.entries(saved.countries||{})){
          if(Object.hasOwn(labels,id)&&deps(id).every(code=>cache.has(code)))state.countries[id]=m==="plan"?"plan":"show";
        }
        if(saved.lang==="en"&&cache.has("en"))state.lang="en";
        apply();
      }
    }catch(_){issue=true}
    panel.removeAttribute("aria-busy");
    panel.onclick=e=>{const btn=e.target.closest("button");if(btn)select(btn)};
    if(issue)status().textContent=msg("Eksik paketleri tekrar indir.","Please download missing packs again.");
    if(new URLSearchParams(location.search).get("lang")==="en"&&!en())reveal(false);
  }
  document.addEventListener("DOMContentLoaded",()=>setTimeout(init,0),{once:true});
  return {groups,en,text,msg,activeFiles};
})();
