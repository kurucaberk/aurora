module.exports=async function checkControlStyles(page){
  await page.evaluate(async()=>{
    if(AuroraFeedback.enabled()){
      const avatar=document.querySelector(".sidebar-footer [data-view=settings]");
      const pointer=(el,type,other=null)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:"mouse",pointerId:7,isPrimary:true,clientX:16,clientY:12,relatedTarget:other}));
      if(avatar){
        pointer(avatar,"pointerdown");
        if(!avatar.getAnimations().some(a=>a.effect.getKeyframes().some(frame=>frame.scale)))throw Error("Profile press");
        pointer(avatar,"pointerup");
      }
      if(matchMedia("(hover:hover) and (pointer:fine) and (forced-colors:none)").matches&&document.documentElement.dataset.glass!=="off"){
        const surface=document.createElement("article");
        surface.className="summary-card";
        surface.style.cssText="position:fixed;left:0;top:0;width:180px;height:80px;pointer-events:none";
        document.body.append(surface);
        pointer(surface,"pointerover");
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const light=document.querySelector("#auroraPointerLight");
        if(!light?.classList.contains("lit"))throw Error("Spotlight missing");
        const position=light.firstElementChild.style.transform;
        pointer(surface,"pointerout",document.body);
        if(!position||light.classList.contains("lit")||position!==light.firstElementChild.style.transform)throw Error("Spotlight moved on exit");
        surface.remove();
      }
    }
    const sample=document.createElement("div");
    sample.style.cssText="position:fixed;top:20px;left:0;pointer-events:none";
    sample.innerHTML='<div data-sort-id="a">9</div><div data-sort-id="b">8</div>';
    document.body.append(sample);
    try{
      const complete=AuroraFeedback.sort(sample);
      sample.prepend(sample.lastElementChild);
      complete?.();
      const first=sample.firstElementChild;
      AuroraFeedback.counter(first,"7");
      AuroraFeedback.counter(first,"6");
      if(first.textContent!=="6"||first.getAnimations().length>1)throw Error("Counter interruption");
      AuroraFeedback.restore(first);
      const clock=document.createElement("div");
      clock.textContent="24:38";
      sample.append(clock);
      AuroraFeedback.counter(clock,"24:38");
      const slots=[...clock.children], width=clock.getBoundingClientRect().width;
      AuroraFeedback.counter(clock,"24:37");
      if(slots.length!==5||slots.some((n,i)=>n!==clock.children[i])||clock.getBoundingClientRect().width!==width||
         slots.slice(0,4).some(n=>n.getAnimations().length)||clock.getAnimations().length||
         (AuroraFeedback.enabled()&&!slots[4].getAnimations().length))throw Error("Stationary timer slots");
      clock.remove();
      for(const selector of ["#dayDetailPanel","#calDayItemsList","#regionPanel .region-list"]){
        const node=document.querySelector(selector);
        if(!node||/auto|scroll/.test(getComputedStyle(node).overflowY))throw Error("Nested scrolling "+selector);
      }
      for(let p=1;p<=3;p++){
        if(renderPriorityBadge(p).includes("prio-dot")||createPriorityBadgeNode(p).children.length||!createPriorityBadgeNode(p,{compact:true}).classList.contains("is-dot-only"))throw Error("Priority label");
      }
      if(AuroraFeedback.enabled() && !sample.lastElementChild.getAnimations().length)throw Error("Sort animation");
    }finally{sample.remove()}
    const layers=document.querySelector("#calendarLayers");
    const field=layers.querySelector("form input");
    field.value="Studio";
    layers.querySelector("form").requestSubmit();
    const entry={tags:CalendarLayers.assign(["example"])};
    if(CalendarLayers.of(entry)!=="Studio"||!CalendarLayers.visible(entry))throw Error("Calendar assignment");
    const check=()=>layers.querySelector(".layer-list label:last-child input").click();
    check();
    if(CalendarLayers.visible(entry)||!CalendarLayers.visible({tags:[]}))throw Error("Calendar visibility");
    check();
    if(!CalendarLayers.visible(entry))throw Error("Calendar restoration");
    const shortcut=getComputedStyle(document.querySelector("#shortcutsCard .shortcut-row"));
    if(shortcut.flexDirection!=="column"||!parseFloat(shortcut.borderTopWidth))throw Error("Shortcut tile");
    if(document.querySelector("#regionShortcut,.ai-model-readonly-pill"))throw Error("Obsolete setting");
    for(const selector of ["#shortcutsCard kbd",".holiday-leave-info[aria-expanded=true]"]){
      const nodes=document.querySelectorAll(selector);
      if(!nodes.length)throw Error("Missing "+selector);
      for(const node of nodes){
        const s=getComputedStyle(node);
        if(node.hasAttribute("data-glint")||!["transparent","rgba(0, 0, 0, 0)"].includes(s.backgroundColor)||s.backgroundImage!=="none"||
           s.boxShadow!=="none"||["Top","Bottom","Left","Right"].some(edge=>parseFloat(s["border"+edge+"Width"])>0))
          throw Error("Unexpected inner box on "+selector);
      }
    }
    if(document.documentElement.dataset.glass==="off"||!matchMedia("(forced-colors:none) and (prefers-contrast:no-preference)").matches)return;
    const buttons=document.querySelectorAll("#northAdd,#notesNewBtn,#noteSubmitBtn,#aiHubSendBtn,.send-btn,#demoOpenAiHubBtn,#focusNow,.role-field-submit,#calFormSubmitBtn");
    const materials=new Set(Array.from(buttons,node=>getComputedStyle(node).backgroundImage));
    if(buttons.length<3||materials.size!==1||!Array.from(materials)[0].includes("linear-gradient"))
      throw Error("Inconsistent primary actions "+Array.from(materials).join(" / "));
  });
};
