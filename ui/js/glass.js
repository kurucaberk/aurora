// Resolve shape only when the pointer enters a control. No per-frame layout reads.
(() => {
  // Swap the entire palette before allowing hover transitions again.
  const root = document.documentElement;
  let paletteFrame;
  new MutationObserver(() => {
    cancelAnimationFrame(paletteFrame);
    root.classList.add("palette-swap");
    paletteFrame = requestAnimationFrame(() => {
      paletteFrame = requestAnimationFrame(() => root.classList.remove("palette-swap"));
    });
  }).observe(root,{attributes:true,attributeFilter:["data-theme"]});

  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const controls = "button,a[href],[role=button],[role=tab],summary";
  const skip = ":disabled,[aria-disabled=true],.cal-tl-hour-hit,.history-scrim,.day-pin,.tour-image,.sidebar-brand,#sidebarBrandBtn,.brand,.cal-day-cell,.ai-hub-session-btn,.cal-tl-block,.tb-win-btn.is-close";
  let current;
  function clear() {
    current?.removeAttribute("data-glint");
    current = null;
  }
  function enter(event) {
    if (!fine.matches || event.pointerType === "touch") return;
    const next = event.target.closest?.(controls);
    if (current === next) return;
    clear();
    if (!next || next.matches(skip)) return;
    const style = getComputedStyle(next);
    const radius = style.borderTopLeftRadius;
    const w = next.offsetWidth, h = next.offsetHeight;
    const r = parseFloat(radius);
    if (!r || !w || !h) return;
    const curved = radius.endsWith("%") ? r >= 49 : r >= Math.min(w,h)/2 - 1;
    current = next;
    next.dataset.glint = !curved ? "soft" : Math.abs(w-h) <= 2 ? "round" : "pill";
  }
  document.addEventListener("pointerover", enter, {passive:true});
  document.addEventListener("pointerout", event => {
    if (current && !(event.relatedTarget instanceof Node && current.contains(event.relatedTarget))) clear();
  }, {passive:true});
  for (const name of ["blur","resize","aurora:viewchange"]) window.addEventListener(name,clear);
  document.addEventListener("pointercancel", clear, {passive:true});
  fine.addEventListener("change",clear);
})();
