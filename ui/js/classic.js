// One Escape handles one foreground operation. Never cancel a committed write.
const ClassicTasks = (() => {
  const pending = new Set();
  const cancelled = new DOMException("Cancelled","AbortError");
  async function run(start) {
    const controller = new AbortController();
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4))).join("-");
    const view = document.querySelector(".view.is-active");
    const task = {controller,view};
    pending.add(task);
    try {
      const stopped = new Promise((_,reject)=>controller.signal.addEventListener("abort",()=>{
        reject(cancelled);
        if(window.__TAURI_INTERNALS__) window.__TAURI__?.core?.invoke("cancel_operation",{id}).catch(()=>{});
      },{once:true}));
      return await Promise.race([start(id,controller.signal),stopped]);
    } finally {pending.delete(task)}
  }
  function ai(method,payload) {
    return run(id=>AuroraApi.ai[method]({...payload,operationId:id}));
  }
  window.addEventListener("keydown",e=>{
    if(e.key!=="Escape"||e.repeat||e.isComposing||e.defaultPrevented)return;
    const view=document.querySelector(".view.is-active");
    const task=[...pending].reverse().find(t=>t.view===view);
    if(task){
      e.preventDefault();
      task.controller.abort();
      Toast.show(Regions.msg("İşlem iptal edildi","Cancelled"));
      return;
    }
    if(e.target?.matches?.("input[type=search]") && e.target.value)return;
    if(e.target?.matches?.("textarea,input:not([type=checkbox]):not([type=radio])") && view?.contains(e.target)){
      e.preventDefault();
      e.target.blur();
      return;
    }
    const cancel=view?.querySelector("#visionConfirmCancelBtn,#aiPlanCloseBtn");
    if(cancel?.getClientRects().length && !cancel.disabled){
      e.preventDefault();
      cancel.click();
    }
  });
  return {run,ai,cancelled};
})();

document.addEventListener("DOMContentLoaded",()=>{
  const legacy=document.getElementById("legacyLink");
  if(window.__TAURI_INTERNALS__)legacy?.addEventListener("click",async e=>{
    e.preventDefault();
    if(!await AuroraApi.desktop.openExternalUrl(legacy.href))Toast.show(Regions.msg("Sayfa açılamadı","Could not open the page"));
  });
});

// Motion is presentational. Commit the new state first so cancellation cannot undo a write.
window.AuroraFeedback=(()=>{
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const fine=matchMedia("(hover:hover) and (pointer:fine)");
  const running=new Map();
  const enabled=()=>!reduced.matches&&!document.hidden&&!document.documentElement.hasAttribute("data-aurora-gesture");
  function play(el,frames,duration=210){
    if(!el?.animate||!enabled()||!el.isConnected)return;
    running.get(el)?.cancel();
    const a=el.animate(frames,{duration,easing:"cubic-bezier(.2,.75,.23,1)"});
    running.set(el,a);
    const done=()=>{if(running.get(el)===a)running.delete(el)};
    a.finished.then(done,done);
  }
  function counter(el,value){
    if(!el||el.textContent===value)return;
    const old=el.textContent;
    el.textContent=value;
    if(!old||!enabled()||!el.getClientRects().length)return;
    const down=value<old?-1:1;
    play(el,[{translate:"0 "+down*4+"px",opacity:.65},{translate:"0 0",opacity:1}],175);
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
  let hot,rect,frame=0,x,y;
  function clear(){
    cancelAnimationFrame(frame);frame=0;
    if(hot){for(const key of ["--light-x","--light-y","--pull-x","--pull-y"])hot.style.removeProperty(key)}
    hot=rect=null;
  }
  function stop(){clear();for(const a of running.values())a.cancel();running.clear()}
  const targets="#northAdd,#notesNewBtn,#view-settings .btn-soft,#view-settings .shortcut-row,#view-settings .desktop-hk-pill";
  document.addEventListener("pointerover",e=>{
    if(!fine.matches||!enabled()||e.pointerType!=="mouse")return;
    const el=e.target.closest?.(targets);
    if(el===hot)return;
    clear();
    if(el&&!el.disabled){hot=el;rect=el.getBoundingClientRect()}
  },{passive:true});
  document.addEventListener("pointermove",e=>{
    if(!hot||!enabled())return;
    x=e.clientX;y=e.clientY;
    if(!frame)frame=requestAnimationFrame(()=>{
      frame=0;
      const dx=x-rect.left,dy=y-rect.top;
      hot.style.setProperty("--light-x",dx+"px");hot.style.setProperty("--light-y",dy+"px");
      hot.style.setProperty("--pull-x",Math.max(-3,Math.min(3,(dx-rect.width/2)*.055))+"px");
      hot.style.setProperty("--pull-y",Math.max(-2,Math.min(2,(dy-rect.height/2)*.1))+"px");
    });
  },{passive:true});
  document.addEventListener("pointerout",e=>{if(hot&&(!(e.relatedTarget instanceof Node)||!hot.contains(e.relatedTarget)))clear()},{passive:true});
  document.addEventListener("scroll",clear,{capture:true,passive:true});
  window.addEventListener("blur",clear);
  document.addEventListener("visibilitychange",stop);
  reduced.addEventListener("change",stop);
  return {play,counter,sort,restore,enabled};
})();
