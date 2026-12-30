// Single motion coordinator for web, the desktop shell and the landing page.
window.AuroraFeedback=(()=>{
  const root=document.documentElement;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const fine=matchMedia("(hover:hover) and (pointer:fine)");
  const contrast=matchMedia("(forced-colors:active)");
  const running=new Map();
  const enabled=()=>!reduced.matches&&!document.hidden&&!root.hasAttribute("data-aurora-gesture");
  const curve="cubic-bezier(.2,.75,.23,1)";
  function animate(el,frames,options={}){
    running.get(el)?.cancel();
    const a=el.animate(frames,{easing:curve,...options,duration:enabled()?(options.duration??210):0});
    running.set(el,a);
    const done=()=>{if(running.get(el)===a)running.delete(el)};
    a.finished.then(done,done);
    return a;
  }
  function play(el,frames,duration=210){
    if(!el?.animate||!enabled()||!el.isConnected)return;
    return animate(el,frames,{duration});
  }
  // Keep the same nodes and text metrics across ticks. The separator never moves.
  function counter(el,value){
    if(!el)return;
    value=String(value);
    const old=el.textContent;
    const digits=/^\d{2}:\d{2}$/.test(value);
    if(old===value&&(!digits||el.dataset.clock))return;
    if(!digits && !/\d/.test(value)){el.textContent=value;return}
    if(digits)el.dataset.clock="true";
    const parts=value.match(/\d|\D+/g)||[];
    const previous=old.match(/\d|\D+/g)||[];
    if(el.childNodes.length!==parts.length||el.children.length!==parts.length){
      el.replaceChildren(...parts.map(t=>{
        const node=document.createElement("span");
        node.className=/\d/.test(t)?"motion-digit":"motion-label";
        node.textContent=t;
        return node;
      }));
    }
    let visible;
    parts.forEach((t,i)=>{
      const node=el.children[i];
      if(node.textContent!==t)node.textContent=t;
      const numeric=/\d/.test(t);
      if(numeric!==node.classList.contains("motion-digit"))node.className=numeric?"motion-digit":"motion-label";
      if(!numeric||!old||previous[i]===t||!enabled())return;
      visible??=el.getClientRects().length>0;
      if(visible)play(node,[{translate:old>value?"0 -.22em":"0 .22em",opacity:.45},{translate:"0 0",opacity:1}],165);
    });
  }
  function sort(grid){
    if(!enabled())return;
    const before=new Map();
    for(const el of grid.querySelectorAll(":scope > [data-sort-id]")){
      const box=el.getBoundingClientRect();
      if(box.top>innerHeight)break;
      if(box.bottom>0)before.set(el.dataset.sortId,box);
    }
    return ()=>{
      for(const el of grid.querySelectorAll(":scope > [data-sort-id]")){
        const old=before.get(el.dataset.sortId),now=el.getBoundingClientRect();
        if(now.top>innerHeight||now.bottom<=0)continue;
        if(!old){play(el,[{opacity:.35},{opacity:1}]);continue}
        const x=old.left-now.left,y=old.top-now.top;
        if(x||y)play(el,[{translate:x+"px "+y+"px"},{translate:"0 0"}],275);
      }
    };
  }
  function restore(el){
    play(el,[{translate:"-7px 0",opacity:.55},{translate:"1px 0",opacity:1,offset:.75},{translate:"0 0"}],260);
  }

  const groupMotion=(()=>{
  const running = new Map();
  function cancel(owner) {
    const group = running.get(owner);
    if (!group) return;
    running.delete(owner);
    group.animations.forEach(a => a.cancel());
  }
  function play(owner, targets, entering, finish, distance = 6) {
    const from=new Map();
    for(const animation of running.get(owner)?.animations||[]){
      const target=animation.effect?.target;
      if(!target||!targets.includes(target))continue;
      const current=getComputedStyle(target);
      from.set(target,{opacity:current.opacity,transform:current.transform});
    }
    cancel(owner);
    if (!enabled() || !Element.prototype.animate || !targets.length) {
      finish?.();
      return;
    }
    const duration = typeof PerfManager!=="undefined" && PerfManager.isLite ? 95 : entering ? 175 : 135;
    const resting = {transform:"translateY(0)",opacity:1};
    const edge = {transform:"translateY(-" + distance + "px)",opacity:0};
    const animations = targets.map(el=>animate(el,[from.get(el) || (entering ? edge : resting), entering ? resting : edge], {
      duration, easing: entering ? "cubic-bezier(.2,.8,.24,1)" : "cubic-bezier(.4,0,.65,1)", fill:"both"
    }));
    const group = {animations,finish};
    running.set(owner,group);
    // External cancellation (e.g. hiding the containing view) must settle the
    // UI. A newer request for this owner has already replaced the group.
    const complete = () => {
      if (running.get(owner) !== group) return;
      cancel(owner);
      finish?.();
    };
    Promise.all(animations.map(a=>a.finished)).then(complete,complete);
  }
  function settle() {
    for (const [owner,group] of running) {
      cancel(owner);
      group.finish?.();
    }
  }

    return {play,cancel,settle};
  })();

  // One clipped light, regardless of the number of cards. Never reset its
  // coordinates while fading. Only the small light texture moves per frame.
  const surfaces=[
    ".settings-card",".summary-card",".holiday-card",".note-card",".note-editor-card",
    ".calendar-board",".day-detail-panel",".day-item-card",".cal-day-cell",".calendar-controls",
    ".cal-tl-block",".cal-mobile-upcoming",".cal-pill",".ai-daily-card",".ai-hub-session-row",
    ".ai-hub-starter-chip",".ai-tone-card",".theme-option",".download-card",".region-row",
    ".region-choice","#regionDetails>summary",".desktop-hk-pill",".shortcut-row",".plan-day",
    ".plan-slot",".ai-hub-bubble",".ai-hub-act-btn",".search-box",".notes-sort-box",
    ".vision-upload-card",".vision-confirm-card",".vision-loading-card",".vision-error-card",
    ".btn-secondary",".portrait-option",".pinned-file","#weekLoad button","#durationChoices button",
    ".chip",".aurora-ambient-bar",".ai-hub-composer",".card",".transfer-row",".region-note",".drawer-item",".pinned-file",
    ".field-input",".ai-plan-box",".ai-action-btn",".plan-bubble",".cmd-item",
    ".btn-soft",".btn-primary",".btn-ghost",".send-btn",".icon-action-btn","#northAdd",
    ".tb-tool-btn",".tb-pomo-preset",".tb-ambient-btn",".demo-bar-btn",".filter-pill",
    "article[class*='card']","section[class*='card']","button[class*='chip']"
  ].join(",");
  const profile=".sidebar-footer .nav-item[data-view=settings]";
  const light=document.createElement("div"),spot=document.createElement("i");
  light.id="auroraPointerLight";
  light.setAttribute("aria-hidden","true");
  light.append(spot);
  let hot,rect,frame=0,x=0,y=0,magnetic=false;
  function clear(){
    if(frame)cancelAnimationFrame(frame);
    frame=0;
    if(!hot)return;
    if(magnetic){hot.style.removeProperty("--pull-x");hot.style.removeProperty("--pull-y")}
    light.classList.remove("lit");
    hot=rect=null;
  }
  function paint(){
    frame=0;
    if(!hot?.isConnected||!enabled()){clear();return}
    if(!rect||x<rect.left||x>rect.right||y<rect.top||y>rect.bottom){
      rect=hot.getBoundingClientRect();
      const radius=getComputedStyle(hot).borderRadius;
      if(!light.isConnected)document.body.append(light);
      Object.assign(light.style,{left:rect.left+"px",top:rect.top+"px",width:rect.width+"px",height:rect.height+"px",borderRadius:radius});
    }
    const dx=x-rect.left,dy=y-rect.top;
    spot.style.transform="translate3d("+(dx-110)+"px,"+(dy-110)+"px,0)";
    light.classList.add("lit");
    if(magnetic){
      hot.style.setProperty("--pull-x",Math.max(-3,Math.min(3,(dx-rect.width/2)*.055))+"px");
      hot.style.setProperty("--pull-y",Math.max(-2,Math.min(2,(dy-rect.height/2)*.1))+"px");
    }
  }
  function move(e){
    if(e.pointerType!=="mouse"||!fine.matches||!enabled()||contrast.matches||e.buttons||root.dataset.glass==="off")return clear();
    if(!hot||e.type==="pointerover"||!hot.contains(e.target)){
      const el=e.target.closest?.(surfaces);
      if(el!==hot){
        clear();
        if(!el||el.disabled||el.closest("[inert],dialog,"+profile))return;
        hot=el;magnetic=el.matches("#northAdd,#notesNewBtn");
      }
    }
    if(!hot)return;
    x=e.clientX;y=e.clientY;
    if(!frame)frame=requestAnimationFrame(paint);
  }
  for(const type of ["pointerover","pointermove"])document.addEventListener(type,move,{passive:true});
  document.addEventListener("pointerout",e=>{
    if(hot&&(!(e.relatedTarget instanceof Node)||!hot.contains(e.relatedTarget)))clear();
  },{passive:true});
  document.addEventListener("scroll",clear,{capture:true,passive:true});
  for(const type of ["resize","blur","aurora:viewchange"])window.addEventListener(type,clear);
  let pressed;
  function press(el,id){
    if(!enabled()||!el?.animate||pressed)return;
    const start=getComputedStyle(el).scale||"none";
    const a=animate(el,[{scale:start==="none"?"1":start},{scale:".92"}],{duration:100,fill:"forwards"});
    pressed={el,id,a};
  }
  function release(e){
    if(!pressed||e.pointerId!=null&&pressed.id!==e.pointerId)return;
    const {el,a}=pressed;
    pressed=null;
    const start=getComputedStyle(el).scale||"none";
    a.cancel();
    if(enabled()&&el.isConnected)play(el,[{scale:start==="none"?"1":start},{scale:".945",offset:.18},{scale:"1.015",offset:.76},{scale:"1"}],245);
  }
  document.addEventListener("pointerdown",e=>{
    clear();
    if(e.button===0&&e.isPrimary!==false)press(e.target.closest?.(profile),e.pointerId);
  },{passive:true,capture:true});
  for(const type of ["pointerup","pointercancel","blur"])window.addEventListener(type,release,true);
  document.addEventListener("keydown",e=>{
    if(!e.repeat&&[" ","Enter"].includes(e.key))press(e.target.closest?.(profile),"keyboard");
  });
  document.addEventListener("keyup",e=>{if(pressed?.id==="keyboard"&&[" ","Enter"].includes(e.key))release(e)});
  function sync(){
    root.toggleAttribute("data-motion-off",reduced.matches||document.hidden);
    if(enabled())return;
    clear();pressed?.a.cancel();pressed=null;
    groupMotion.settle();
    for(const a of running.values()){try{a.finish()}catch{a.cancel()}}
  }
  document.addEventListener("visibilitychange",sync);
  reduced.addEventListener("change",sync);
  fine.addEventListener("change",clear);
  contrast.addEventListener("change",clear);
  sync();
  return {animate,play,counter,sort,restore,enabled,groupMotion,reduced};
})();
