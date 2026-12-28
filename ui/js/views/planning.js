// One local schedule for the home surface, palette and chat. Dates are civil days.
const DayPlan = (() => {
  const durations = [15,25,45,60];
  const weekNames = ["Paz","Pzt","Sal","Çar","Per","Cum","Cmt"];
  const stamp = n => String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
  const minutes = time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? Number(time.slice(0,2))*60+Number(time.slice(3)) : null;
  let choice = 25, offset = 0, expanded = false, timer = 0, until = 0;
  let from = 8, to = 22;
  try {
    const pref=JSON.parse(localStorage.getItem("aurora.dayPlan")||"null");
    if (durations.includes(pref?.choice)) choice=pref.choice;
    if (Number.isInteger(pref?.from) && Number.isInteger(pref.to) && pref.from>=0 && pref.from<pref.to && pref.to<=24) {
      from=pref.from; to=pref.to;
    }
  } catch {}
  function save(){
    try { localStorage.setItem("aurora.dayPlan",JSON.stringify({choice,from,to})); } catch {}
  }

  // Merge overlapping spans before counting occupied minutes. Include overnight carry.
  function analyze(items, date, previous, start, end, now, duration) {
    const busy=[], notes=[];
    for(const it of items){
      if(it.completed || (it.date!==date && it.date!==previous)) continue;
      const time=minutes(it.time);
      if(time==null){
        if(it.date===date) notes.push(it.title);
        continue;
      }
      const a=time-(it.date===previous?1440:0);
      const b=a+Math.min(960,Math.max(1,Number(it.durationMin)||60));
      if (b>start && a<end) busy.push({a:Math.max(start,a),b:Math.min(end,b),title:it.title});
    }
    busy.sort((x,y)=>x.a-y.a||y.b-x.b);
    const spans=[],conflicts=[];
    let last;
    for(const item of busy){
      if(last && last.b>item.a) conflicts.push(stamp(item.a)+"–"+stamp(Math.min(last.b,item.b))+" · "+last.title+" / "+item.title);
      if(!last || last.b<item.a) spans.push({a:item.a,b:item.b});
      else spans[spans.length-1].b=Math.max(last.b,item.b);
      if(!last || item.b>last.b) last=item;
    }
    const gaps=[];
    let cursor=Math.max(start,now);
    for(const span of spans){
      if(span.a>cursor) gaps.push([cursor,span.a]);
      cursor=Math.max(cursor,span.b);
    }
    if(cursor<end) gaps.push([cursor,end]);
    const slots=[];
    for(const [a,b] of gaps){
      const first=Math.ceil(a/5)*5;
      if(first+duration<=b) slots.push(first);
    }
    // Offer an afternoon and evening alternative even on a completely free day.
    for(const hour of [13,18]) if(gaps.some(([a,b])=>a<=hour*60 && b>=hour*60+duration) &&
      slots.every(t=>Math.abs(t-hour*60)>=duration)) slots.push(hour*60);
    return {date,spans,conflicts,notes,slots:slots.sort((a,b)=>a-b),
      occupied:spans.reduce((n,s)=>n+s.b-s.a,0),
      available:gaps.reduce((n,[a,b])=>n+b-a,0),
      immediate:gaps[0]?.[0]===now ? gaps[0][1]-now : 0};
  }

  function week(now=new Date(), count=7, duration=choice){
    const dates=Array.from({length:count+1},(_,i)=>DateUtils.toLocalDateStr(DateUtils.addDays(now,i-1)));
    const items=DataStore.calendarRange(dates[0],dates[count]).slice();
    return dates.slice(1).map((date,i)=>{
      const context=CalendarView.getClientDayContext(date);
      for(const exam of context.exams) items.push({date,time:exam.time,title:exam.course,durationMin:60});
      const day=analyze(items,date,dates[i],from*60,to*60,i?0:now.getHours()*60+now.getMinutes()+1,duration);
      day.label=[context.holiday?.name,...context.shifts.map(s=>s.label),...context.leaves.map(s=>s.title)].filter(Boolean).join(" · ");
      day.short=weekNames[DateUtils.addDays(now,i).getDay()];
      return day;
    });
  }
  const length = m => [Math.floor(m/60)?Math.floor(m/60)+" sa":"",m%60?m%60+" dk":""].filter(Boolean).join(" ") || "0 dk";
  const studio = () => window.__AURORA_DESKTOP_CTX__?.FocusStudio;
  function mount(){
    const grid=document.querySelector("#view-home .summary-grid");
    if(!grid || $("dayPlan")) return;
    const card=document.createElement("article");
    card.className="summary-card";
    card.id="dayPlan";
    card.setAttribute("aria-labelledby","dayPlanTitle");
    card.innerHTML = `
      <div class="plan-head"><div><h2 id="dayPlanTitle" class="card-title">Odak zamanı</h2>
        <p id="planHint"></p></div>
        <div class="plan-buttons"><button type="button" id="focusNow" class="btn btn-primary"></button>
        <button type="button" id="weekToggle" aria-controls="planBody" aria-expanded="false" class="btn btn-soft">7 günü gör</button></div>
      </div>
      <div id="planBody" hidden>
        <div class="plan-line"><div id="durationChoices" role="group" aria-label="Odak süresi"></div>
        <form id="planHours"><label>Başlangıç <input aria-label="Başlangıç saati" type="number" min="0" max="23" required></label>
        <label>Bitiş <input aria-label="Bitiş saati" type="number" min="1" max="24" required></label>
        <button class="btn btn-soft">Uygula</button></form></div>
        <div id="weekLoad" role="group" aria-label="Günlük doluluk"></div>
        <div id="planSummary" role="status"></div>
        <div id="planWarnings"></div>
        <div id="planSlots" class="plan-buttons"></div>
        <small>Seçtiğin saat takvim formuna gelir. Sen kaydedene kadar yeni kayıt oluşmaz. Saat belirtilmeyen planlar süreye dahil edilmez.</small>
      </div>`;
    grid.before(card);
    const form=$("planHours");
    form.elements[0].value=from;form.elements[1].value=to;
    form.onsubmit=e=>{
      e.preventDefault();
      const a=form.elements[0].valueAsNumber,b=form.elements[1].valueAsNumber;
      if(a>=b) return Toast.show("Bitiş saati başlangıçtan sonra olmalı.");
      from=a;to=b;save();render();
    };
    $("weekToggle").onclick=()=>{expanded=!expanded;render();};
    $("focusNow").onclick=focus;
    for(const m of durations) button($("durationChoices"),m+" dk",()=>{choice=m;save();render();}).dataset.duration=m;
    for(let i=0;i<7;i++) button($("weekLoad"),"",()=>{offset=i;render();});
  }
  function button(root,text,action){
    const el=document.createElement("button");el.type="button";el.textContent=text;el.onclick=action;root.append(el);return el;
  }
  function render(){
    if(Router.currentView!=="home" || document.hidden) return;
    mount();
    if(!$("dayPlan")) return;
    const days=week(new Date(),expanded?7:1),today=days[0];
    const active=studio();
    const running=active?.running || Boolean(until);
    const paused=active && !active.running && active.remainingSec>0 && active.remainingSec<active.totalSec;
    const start=$("focusNow");
    start.hidden=!running && !paused && today.immediate<choice;
    start.textContent=running ? (active?"Sayacı aç":"Odağı durdur") : paused?"Sayacı aç":choice+" dk başlat";
    $("planHint").textContent=until ? "Odak sürüyor" : active?.running ? "Odak Stüdyosu çalışıyor" :
      paused ? "Duraklatılmış bir oturumun var" : today.immediate>=choice ?
      "Şimdi "+length(today.immediate)+" boşluk var · "+stamp(from*60)+"–"+stamp(to*60) :
      today.slots.length ? "İlk uygun başlangıç "+stamp(today.slots[0]) : "Bugün "+choice+" dk için uygun aralık kalmadı";
    $("weekToggle").setAttribute("aria-expanded",String(expanded));
    $("weekToggle").textContent=expanded?"Daralt":"7 günü gör";
    $("planBody").hidden=!expanded;
    if (!expanded) return;
    for(const el of $("durationChoices").children) el.setAttribute("aria-pressed",String(+el.dataset.duration===choice));
    const current=days[offset];
    days.forEach((d,i)=>{
      const b=$("weekLoad").children[i];
      const pct=Math.round(d.occupied*100/((to-from)*60));
      b.setAttribute("aria-pressed",String(i===offset));
      b.setAttribute("aria-label",DateUtils.formatLongTurkish(d.date)+", "+length(d.occupied)+" dolu, "+d.conflicts.length+" çakışma");
      b.innerHTML="<span>"+(i?d.short:"Bugün")+"</span><b>"+Number(d.date.slice(8))+"</b><i></i><small>%"+pct+"</small>";
      b.style.setProperty("--load",pct+"%");
      b.classList.toggle("has-overlap",!!d.conflicts.length);
    });
    $("planSummary").textContent=DateUtils.formatLongTurkish(current.date)+" · "+length(current.occupied)+" planlı · "+length(current.available)+" boş";
    const warnings=$("planWarnings");
    warnings.replaceChildren();
    for(const text of [current.label,current.notes.length?"Saati olmayanlar · "+current.notes.join(", "):"",...current.conflicts.map(c=>"Çakışma · "+c)].filter(Boolean)){
      const p=document.createElement("p");p.textContent=text;warnings.append(p);
    }
    const slots=$("planSlots");
    const old=slots.contains(document.activeElement)?document.activeElement.textContent:null;
    slots.replaceChildren();
    for(const t of current.slots){
      const b=button(slots,stamp(t)+"–"+stamp(t+choice),()=>draft(current.date,t));
      b.className="btn btn-soft"; b.setAttribute("aria-label",b.textContent+" için takvimde plan hazırla");
      if(old===b.textContent) b.focus({preventScroll:true});
    }
    if(!current.slots.length) slots.textContent=choice+" dakikalık boşluk yok.";
    button(slots,"Takvimde aç",()=>draft(current.date,null)).className="btn btn-soft";
  }
  function draft(date,t){
    if (t!==null && !week().find(d=>d.date===date)?.slots.includes(t)) {
      render();Toast.show("Bu saat değişti. Güncel boşlukları kontrol et.");return;
    }
    if(CalendarView.editingId || $("calItemTitle")?.value.trim() || $("calItemContent")?.value.trim()){
      Toast.show("Takvimde bir taslağın var. Önce onu tamamla.");Router.navigate("calendar");return;
    }
    if(t===null) CalendarView.viewMode="timeline";
    CalendarView.focusDate(date);
    Router.navigate("calendar");
    if(t===null)return;
    CalendarView.mountSmartControls();
    const time=$("calItemTime");
    time.dataset.allDay="false";time.value=stamp(t);CalendarView.syncPickerDisplay(time);
    CalendarView.setDurationUi(choice);
    $("calItemTitle").value="Odak zamanı";
    $("calItemTitle").select();
    $("calItemTitle").scrollIntoView({block:"nearest"});
  }
  function focus(){
    const active=studio();
    if(active && (active.running || (active.remainingSec>0 && active.remainingSec<active.totalSec))){
      if(!active.isOpen)active.togglePopover();
      return;
    }
    if(until){stopDemo(false);return;}
    if(week(new Date(),1)[0].immediate<choice){render();return;}
    if(active) active.startBlock(choice);
    else {
      until=Date.now()+choice*60000;
      timer=setInterval(()=>{
        const left=Math.ceil((until-Date.now())/1000);
        if(left<=0) return stopDemo(true);
        if(!document.hidden && Router.currentView==="home")
          $("planHint").textContent="Odak · "+stamp(left);
      },1000);
    }
    render();
  }
  function stopDemo(finished){
    clearInterval(timer);until=0;render();
    if(finished) Toast.show("Odak süresi tamamlandı");
  }
  function open(m){
    if(durations.includes(m)) choice=m;
    offset=0;expanded=true;Router.navigate("home");render();
    $("weekToggle")?.focus({preventScroll:true});
    $("dayPlan")?.scrollIntoView({block:"nearest"});
  }
  return {render,open,analyze,week};
})();
