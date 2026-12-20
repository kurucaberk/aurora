// Keep pointer feedback independent of layout and keyboard focus.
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

  // Text fields match :focus-visible even after a pointer click. Keep the
  // editing caret and selection intact, and restore rings on keyboard navigation.
  document.addEventListener("pointerdown", () => {
    root.toggleAttribute("data-pointer-focus", true);
  }, {capture:true, passive:true});
  document.addEventListener("keydown", event => {
    if (event.isComposing || event.key === "Process") return;
    const editing = event.target.matches?.("input, textarea, [contenteditable=true]");
    if (event.key === "Tab" || event.key === "Escape" ||
        (!editing && /^(Arrow|Home|End|Enter| |F6)/.test(event.key)) ||
        ((event.ctrlKey || event.metaKey || event.altKey) && !editing)) {
      root.removeAttribute("data-pointer-focus");
    }
  }, true);

  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const controls = "button,a[href],[role=button],[role=tab],summary";
  const skip = ":disabled,[aria-disabled=true],.cal-tl-hour-hit,.history-scrim,.day-pin,.tour-image,.sidebar-brand,#sidebarBrandBtn,.brand,.cal-day-cell,.ai-hub-session-btn,.cal-tl-block,.tb-win-btn.is-close";
  // Other controls inherit their own radius. Do not measure an element on hover.
  const round = ".icon-action-btn, .icon-btn, #cmdPaletteBtn, #aiHubToggleSbBtn, #aiHubClosePrefsBtn, #aiHubAttachBtn, .ai-hub-session-del, .aurora-ambient-refresh";
  const pill = ".nav-item, .nav-links a, .btn, .btn-soft, .btn-primary, .btn-ghost, .chip, .cal-mode-btn, .filter-pill, .demo-bar-btn, .tour-picker button";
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
    current = next;
    next.dataset.glint = next.matches(round) ? "round" : next.matches(pill) ? "pill" : "soft";
  }
  document.addEventListener("pointerover", enter, {passive:true});
  document.addEventListener("pointerout", event => {
    if (current && !(event.relatedTarget instanceof Node && current.contains(event.relatedTarget))) clear();
  }, {passive:true});
  for (const name of ["blur","resize","aurora:viewchange"]) window.addEventListener(name,clear);
  document.addEventListener("pointercancel", clear, {passive:true});
  fine.addEventListener("change",clear);
})();
