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
  ],
  "FR": [
    "6b22154f267e6003fd260440abe43b98a044ac0bd8d8be636acea6e1fb5f6580",
    5
  ],
  "ES": [
    "0ba2eed52d9efb349669bbbd35aa2e79e47603bfd8d1cec9f287f8f6a8356c0c",
    4
  ],
  "IT": [
    "3ca55236a7ea03efb7de59412ea7343ad47ebd0b7b28c96bd1671344f8ada1c9",
    7
  ],
  "NL": [
    "c05937d548a96ac88942ee9978e9997f44e4501fe33d70ef2fb35d65261eb7bd",
    5
  ],
  "BE": [
    "b29c6da07e410fc14d4849accf4dd107d12c496878115b3b404c2eefbb21b117",
    5
  ],
  "AT": [
    "e79fe720677aff7aef7b0d26440ec72c89bdecb49a2c690876e067d1eff88f07",
    6
  ],
  "PT": [
    "e117e39d057e0e229ef0fb8b01f9ca14fbdb0343502bf85542e3dfb1d4fc2b8c",
    7
  ],
  "PL": [
    "c1ac935fdbf6bfea009b6115242e4e9bb58ea4a5f865fefc044a980d05c9e27c",
    7
  ],
  "IE": [
    "eb3c8b9c1df79fc125455ea835df884d5732626c83dfb06c6d1f25b78c86b4d2",
    5
  ],
  "SE": [
    "50cd09f4e0b9488d41740df951b45904b93d66d552e73d5ab468502a55a70ac3",
    6
  ],
  "FI": [
    "90a425544b642042207f71aad908e3628850985f2975c8367f1fbfb083eea427",
    7
  ],
  "NO": [
    "0d7445a49a46925c281c2b8b26e7157f8c5792a8704ebc4ea7c81af6df4389b3",
    6
  ],
  "DK": [
    "33a2093925a545993ae315765ee31f5ecc34d3c0fb3c57e21f3b5456333e72f8",
    5
  ],
  "GR": [
    "4dd032ea024d02b49db266f594555d88b4a49972bc884983ba664e37d58a900f",
    6
  ],
  "CA": [
    "f2481684b429af41bd4d89c19b85013fc4bce04b33ab1f732cb7a45b451baa79",
    3
  ],
  "BR": [
    "8149377b5a5ae1f855c89c2059e4efd57f1c242a93bb8fb767e27fd88763a332",
    5
  ],
  "MX": [
    "6df08fc4d9be0ad5a20e31509a2efda7115e1d08d5b6cfff69057c0591ce4d14",
    4
  ],
  "AR": [
    "ef63b86073a06b0c899cf30d7704a6a7556861251b4a2ec2d7c62eb6b0b188ab",
    10
  ],
  "AU": [
    "9f67ccd50e4b35ed7c1f2c2ff85b42f8dfc8f843d348b2e75994c0e20b947c07",
    3
  ],
  "NZ": [
    "1135eafffe9ad769a42a29b6b0921e806e4211c3c9fc42750fe56be14ae390d4",
    6
  ],
  "JP": [
    "27954f1319daedf59ff7f52a542079bd791ab1c0c99c5c4dae6ad7542d12e35e",
    8
  ],
  "KR": [
    "0b38a136480d5070ad6cb3f1a6286c2c1eafabbecafe225967285ac162a4b601",
    11
  ],
  "SG": [
    "56c8eb52e458abda68c19649b89839f5f85aabdf39e94b6cb4dc19bcac38a171",
    6
  ],
  "IN": [
    "b2a904f8677874dd1017fe73c0d8e7dddd9ebaa165dda6c338ac5df155ab1e72",
    9
  ],
  "ID": [
    "5119bdabb64891c9ad2b6419e5ddf89b9549f7e9f522b4f02683f7341eda83f3",
    9
  ],
  "PH": [
    "0f2480483fc1c3941c6b5ec95f2f738c267429cacbc13dcd156d3b5a5554e626",
    8
  ],
  "ZA": [
    "a800a471e08ad5bc69adf800b4cef68a0925812f5135a9ae731b6d4394ba4b08",
    6
  ],
  "CN": [
    "5633d7bf4c8e70e4eff9bbdb348a4f58ab5c78719e1447f3eee029fac891fd71",
    9
  ],
  "AE": [
    "6d4e059753ace8f6f610a04c0c3479fa4dd22c0ac8fa62943ed4bb23757b0923",
    7
  ],
  "AZ": [
    "c2b5ffd38bf3134c103966171649e84fe796b750e4f57c950f5c53e19ad491b3",
    13
  ],
  "GB-SCT": [
    "84d800063469b11e67901addc7779d0d463c71bfd4b4edc8bbf4e3a44efda03d",
    5
  ],
  "GB-NIR": [
    "08435b7ee415303514db41db51f260d7606461966c3b6e5bdd78c55fe481366a",
    6
  ]
};
  const labels = {
    "FR":["Fransa","France"],
    "ES":["İspanya","Spain"],
    "IT":["İtalya","Italy"],
    "NL":["Hollanda","Netherlands"],
    "BE":["Belçika","Belgium"],
    "AT":["Avusturya","Austria"],
    "PT":["Portekiz","Portugal"],
    "PL":["Polonya","Poland"],
    "IE":["İrlanda","Ireland"],
    "SE":["İsveç","Sweden"],
    "FI":["Finlandiya","Finland"],
    "NO":["Norveç","Norway"],
    "DK":["Danimarka","Denmark"],
    "GR":["Yunanistan","Greece"],
    "CA":["Kanada · ulusal","Canada · national"],
    "BR":["Brezilya","Brazil"],
    "MX":["Meksika","Mexico"],
    "AR":["Arjantin","Argentina"],
    "AU":["Avustralya · ulusal","Australia · national"],
    "NZ":["Yeni Zelanda","New Zealand"],
    "JP":["Japonya","Japan"],
    "KR":["Güney Kore","South Korea"],
    "SG":["Singapur","Singapore"],
    "IN":["Hindistan · ulusal","India · national"],
    "ID":["Endonezya","Indonesia"],
    "PH":["Filipinler","Philippines"],
    "ZA":["Güney Afrika","South Africa"],
    "CN":["Çin · resmî günler","China · statutory days"],
    "AE":["Birleşik Arap Emirlikleri","United Arab Emirates"],
    "AZ":["Azerbaycan","Azerbaijan"],
    "GB-SCT":["İskoçya","Scotland"],
    "GB-NIR":["Kuzey İrlanda","Northern Ireland"],
    TR:["Türkiye","Türkiye"],DE:["Almanya","Germany"],
    "DE-BE":["Berlin · Almanya","Berlin · Germany"],
    "DE-BY":["Bavyera · eyalet geneli","Bavaria · statewide"],
    US:["ABD · federal izin günleri","US · observed federal holidays"],
    "GB-EAW":["Birleşik Krallık · İngiltere ve Galler","UK · England and Wales"]
  };
  const key="aurora.regions.v1";
  const cache=new Map();
  const flagBase=new URL("../flags/",document.currentScript.src);
  function flag(code){
    const img=document.createElement("img");
    const name=labels[code]?.[Number(en())] || "";
    img.className="country-flag";
    img.src=new URL(code.slice(0,2).toLowerCase()+".svg",flagBase).href;
    img.alt=name;img.title=name;
    img.width=22;img.height=16;
    return img;
  }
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
  async function obtain(id,raw,signal) {
    if(!known(id)) throw Error("Unknown pack");
    if(native()){
      // WKWebView custom origins need not expose SubtleCrypto.
      raw=await window.__TAURI__.core.invoke("region_pack",{id,cached:raw??null});
      return [raw,JSON.parse(raw)];
    }
    if (raw===undefined) {
      const ctrl=new AbortController();
      signal?.addEventListener("abort",()=>ctrl.abort(),{once:true});
      const timeout=setTimeout(()=>ctrl.abort(),15000);
      try {
        const response=await fetch(path(id),{signal:ctrl.signal,credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",cache:"no-store"});
        if (!response.ok) throw Error("Pack unavailable");
        raw=await response.text();
      } finally {clearTimeout(timeout)}
    }
    return [raw,await verify(id,raw)];
  }
  function download(id,signal) {
    return cache.has(id)?[state.files[id],cache.get(id)]:obtain(id,undefined,signal);
  }

  // Supplements are data only. Never replace a verified base year or a language pack.
  const syncing=new Set();
  function mergeYears(id,raw){
    if(typeof raw!=="string"||raw.length>120000)return false;
    const data=JSON.parse(raw), base=cache.get(id);
    if(!base||data.id!==id||data.schema!==1||!data.years)return false;
    for(const [year,rows] of Object.entries(data.years)){
      if(!/^\d{4}$/.test(year)||+year<=2035||!Array.isArray(rows)||!rows.length||rows.length>150)return false;
      for(const row of rows){
        if(!Array.isArray(row)||row.length!==4||!row.every(x=>typeof x==="string"&&x.length<200&&!/[<>&"\u0000-\u001f]/.test(x)))return false;
        const [key,name,,date]=row;
        if(!/^\d{4}$/.test(key)||!name||date!==year+"-"+key.slice(0,2)+"-"+key.slice(2)||new Date(date).toISOString().slice(0,10)!==date)return false;
      }
    }
    Object.assign(base.years,data.years);
    return true;
  }
  async function extend(id){
    const year=new Date().getFullYear(), slot="aurora.annual."+id;
    if(syncing.has(id)||year<2027||!known(id)||id==="en")return;
    syncing.add(id);
    try{
      const saved=localStorage.getItem(slot);
      if(saved && mergeYears(id,saved) && cache.get(id).years[year+9])return;
      const last=Number(localStorage.getItem(slot+".try"));
      if(Date.now()-last<86400000||!navigator.onLine)return;
      localStorage.setItem(slot+".try",Date.now());
      let raw;
      if(native())raw=await window.__TAURI__.core.invoke("region_pack",{id:"annual:"+id,cached:null});
      else {
        const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
        try{
          const res=await fetch("https://raw.githubusercontent.com/kurucaberk/aurora-web/main/packs/annual/"+id+".json",{credentials:"omit",referrerPolicy:"no-referrer",signal:ctrl.signal,redirect:"error"});
          if(!res.ok)return;
          raw=await res.text();
        }finally{clearTimeout(timer)}
      }
      if(!activeFiles().has(id)||!mergeYears(id,raw))return;
      localStorage.setItem(slot,raw);
      HolidayEngine.dayMap.clear();HolidayEngine.groupsByYear.clear();
      HolidayEngine._bridges=new WeakMap();
      ViewScheduler.markDirty("home","holidays","calendar");
      if(Router.currentView==="holidays")HolidayEngine.renderHolidaysView();
      if(Router.currentView==="calendar")CalendarView.render();
    }catch{/* Keep the last offline calendar. Retry on a later day. */}
    finally{syncing.delete(id)}
  }
  function refreshYears(){activeFiles().forEach(extend)}
  window.addEventListener("online",refreshYears);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)refreshYears()});
  setInterval(refreshYears,86400000);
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

  const additions={"Apple veya Google Takvim’den dışa aktardığın .ics dosyasını içe aktar. Aurora’daki etkinlikleri taşımak için .ics dosyasını indirip diğer takvimde aç. Bu işlem sürekli eşitleme yapmaz.":"Import an .ics file exported from Apple or Google Calendar. To move Aurora events, download the .ics file and open it in the other calendar. This is a one-time transfer.","Görsel yapıştır":"Paste image","Örnek sohbeti aç":"Open sample chat","Masaüstü uygulamasını indir ↗":"Download desktop app ↗","Aurora yedeği":"Aurora backup","Planlar ve ayarlar · JSON":"Plans and settings · JSON","Takvim etkinlikleri · ICS":"Calendar events · ICS","Geri yükle":"Restore","İndir":"Download","İçe aktar":"Import","İşlemi iptal et · Taslağı koru":"Cancel and keep draft","Takvim içe aktar (.ics)":"Import calendar (.ics)","Yedeği indir (.json)":"Download backup (.json)","Yedekten geri yükle":"Restore backup","Takvimi indir (.ics)":"Download calendar (.ics)"};
  function text(value) {
    if(!en() || !value)return value;
    const dict=cache.get("en").messages;
    const norm=value.trim().replace(/\s+/g," ");
    let tr=Object.prototype.hasOwnProperty.call(dict,norm)?dict[norm]:Object.prototype.hasOwnProperty.call(additions,norm)?additions[norm]:"";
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
  const fold=s=>s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/ı/g,"i");
  function filterRows(){
    const query=fold(document.getElementById("regionSearch").value.trim());
    let visible=0;
    for(const row of document.querySelectorAll("#regionPanel [data-code]")){
      const id=row.dataset.code;
      row.hidden=!fold(id+" "+labels[id].join(" ")).includes(query);
      if(!row.hidden)visible++;
    }
    document.getElementById("regionEmpty").hidden=visible>0;
  }
  function draw(){
    const panel=document.getElementById("regionPanel");
    const lang=en()?"en":"tr";
    const option=(id)=>'<button type="button" class="region-choice" data-language="'+id+'" aria-pressed="'+(lang===id)+'">'+
      (id==="tr"?"Türkçe":"English"+(cache.has("en")?"":" ↓ "+catalog.en[1]+" KB"))+'</button>';
    const query=document.getElementById("regionSearch")?.value||"";
    const locale=en()?"en":"tr";
    const cards=Object.entries(labels).sort(([a,x],[b,y])=>Number(!!state.countries[b])-Number(!!state.countries[a])||
      x[Number(en())].localeCompare(y[Number(en())],locale)).map(([id,names])=>{
      const mode=state.countries[id];
      const size=deps(id).reduce((n,i)=>n+(cache.has(i)?0:catalog[i][1]),0);
      return '<div class="region-row" data-code="'+id+'"><div><strong>'+names[Number(en())]+'</strong><small>'+
        (mode?msg("Çevrimdışı kullanılabilir","Available offline"):size+" KB")+'</small></div><div class="region-actions">'+
        (mode?'<button type="button" class="region-choice" data-mode="'+id+'" aria-pressed="'+(mode==="plan")+'">'+
          (mode==="plan"?msg("İzin hesabına dahil","Count for leave"):msg("Yalnızca göster","Display only"))+'</button>':'')+
        '<button type="button" class="region-choice" data-pack="'+id+'">'+(mode?msg("Kaldır","Remove"):size?msg("İndir","Download"):msg("Ekle","Add"))+'</button></div></div>';
    }).join("");
    panel.innerHTML='<div class="region-heading"><h2>'+msg("Dil ve bölge","Language & region")+'</h2>'+option("tr")+option("en")+
      (cache.has("en")&&!en()?'<button type="button" class="region-choice" data-remove-en>English · Kaldır</button>':'')+
      '</div><p>'+msg("Yalnızca seçtiğin paketler indirilir. Türkçe uygulamanın varsayılan dilidir.","Only selected packs are downloaded. English is in preview. Some assistant responses and tools still use Turkish.")+'</p>'+
      '<details id="regionDetails"'+(panel.querySelector("details")?.open?" open":"")+'><summary>'+msg("Tatil takvimleri","Holiday calendars")+' · '+Object.keys(state.countries).length+'</summary><p>'+
      msg("Seçili takvimler her yıl internetten güncellenir. İlk takvim izin hesabına katılır. Diğerlerini ekledikten sonra modunu değiştirebilirsin. Kaldırmak kişisel planlarını silmez.","Selected calendars update online every year. Your first calendar counts towards leave. Toggle each additional calendar to include it. Removing it keeps your plans.")+
      '</p><input id="regionSearch" type="search" autocomplete="off" aria-label="'+msg("Ülke veya bölge ara","Find a country or region")+'" placeholder="'+msg("Ülke veya bölge ara","Find a country or region")+'">'+
      '<p id="regionEmpty" hidden>'+msg("Eşleşme yok.","No matches.")+'</p><div class="region-list">'+cards+'</div><p class="region-note">'+msg("Ulusal takvimler yerel tatilleri kapsamayabilir. Bazı tarihler tahminidir. İzin hesabı pazartesi–cuma çalışma haftasını esas alır.","National calendars may omit local days. Some dates are estimates. Leave calculations assume a Monday–Friday workweek.")+'</p></details>'+
      '<div id="packStatus" role="status" aria-live="polite"></div>';
    for(const row of panel.querySelectorAll("[data-code]")){
      const img=flag(row.dataset.code);img.alt="";img.loading="lazy";
      row.querySelector("strong").prepend(img);
    }
    const search=document.getElementById("regionSearch");
    search.oninput=filterRows;
    search.value=query;
    filterRows();
    for(const btn of panel.querySelectorAll("[data-pack],[data-mode]")){
      btn.setAttribute("aria-label",btn.textContent+" · "+labels[btn.dataset.pack||btn.dataset.mode][Number(en())]);
    }
    document.getElementById("regionManage").textContent=msg("Ülke veya bölge ekle","Add country or region");
  }

  function apply(){
    refreshYears();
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
    if(typeof AuroraAiHub!=="undefined" && !AuroraAiHub.messages.length){
      AuroraAiHub.refreshStarters();
      AuroraAiHub.renderWelcomeContext();
    }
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
      if(needed.length)await ClassicTasks.run((_,signal)=>Promise.all(needed.map(async code=>{
        const [raw,value]=await download(code,signal);
        next.files[code]=raw;
        data.set(code,value);
      })));
      const keep=new Set(Object.keys(next.countries).flatMap(deps));
      for(const file of Object.keys(next.files))if(file!=="en"&&!keep.has(file)){
        delete next.files[file];data.delete(file);localStorage.removeItem("aurora.annual."+file);localStorage.removeItem("aurora.annual."+file+".try");
      }
      localStorage.setItem(key,JSON.stringify(next));
      state=next;cache.clear();data.forEach((v,k)=>cache.set(k,v));
      apply();
      status().textContent=msg("Kaydedildi","Saved");
      const selector=["language","mode","pack"].find(name=>button.dataset[name]);
      if(selector){
        const target=panel.querySelector("[data-"+selector+"='"+button.dataset[selector]+"']");
        target?.focus({preventScroll:true});
        target?.scrollIntoView({block:"nearest"});
      }
    }catch(e){
      if(e===ClassicTasks.cancelled){status().textContent="";return;}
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
          if(Object.prototype.hasOwnProperty.call(labels,id)&&deps(id).every(code=>cache.has(code)))state.countries[id]=m==="plan"?"plan":"show";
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
  return {groups,en,text,msg,activeFiles,flag};
})();
