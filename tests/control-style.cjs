module.exports=async function checkControlStyles(page){
  await page.evaluate(()=>{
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
