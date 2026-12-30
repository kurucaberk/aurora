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
