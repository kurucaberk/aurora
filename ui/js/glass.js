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

  // Only an actual Tab move opts into focus rings. A dialog's initial focus,
  // typing and keyboard shortcuts must not turn them on.
  const pointerMode = () => root.setAttribute("data-pointer-focus", "");
  pointerMode();
  document.addEventListener("pointerdown", pointerMode, {capture:true, passive:true});
  document.addEventListener("mousedown", pointerMode, {capture:true, passive:true});
  document.addEventListener("keydown", event => {
    if (event.isComposing) return;
    if (event.key === "Tab" && !event.ctrlKey && !event.metaKey && !event.altKey) {
      root.removeAttribute("data-pointer-focus");
    } else if (event.key === "Escape" || event.key === "Enter" || event.ctrlKey || event.metaKey) {
      pointerMode();
    }
  }, true);
  document.addEventListener("aurora:dialog-open", pointerMode);
  window.addEventListener("aurora:viewchange", pointerMode);

  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const controls = "button,a[href],[role=button],[role=tab],summary";
  const skip = ":disabled,[aria-disabled=true],.cal-tl-hour-hit,.history-scrim,.day-pin,.tour-image,.sidebar-brand,#sidebarBrandBtn,.brand,.cal-day-cell,.ai-hub-session-btn,.cal-tl-block,.tb-win-btn";
  // Other controls inherit their own radius. Do not measure an element on hover.
  const round = ".icon-action-btn, .icon-btn, #cmdPaletteBtn, #aiHubToggleSbBtn, #aiHubClosePrefsBtn, #aiHubAttachBtn, .ai-hub-session-del, .aurora-ambient-refresh";
  const pill = ".nav-item, .nav-links a, .btn, .btn-soft, .btn-primary, .btn-ghost, .chip, .cal-mode-btn, .filter-pill, .demo-bar-btn, .tour-picker button";
  let current;
  function clear() {
    current?.removeAttribute("data-glint");
    current = null;
  }
  let moving = null;
  function illuminate(next) {
    if (moving?.contains(next)) return;
    if (current === next) return;
    clear();
    if (!next || next.matches(skip)) return;
    current = next;
    next.dataset.glint = next.matches(round) ? "round" : next.matches(pill) ? "pill" : "soft";
  }
  function enter(event) {
    if (!fine.matches || event.pointerType === "touch") return;
    illuminate(event.target.closest?.(controls));
  }

  // desktop/core.js sets the platform class after this deferred script runs.
  document.addEventListener("DOMContentLoaded", () => {
    if (!root.classList.contains("platform-macos")) return;
    // Observe actual movement, including the inertial tail. No wheel interception,
    // scrollTop writes, synchronous layout reads or per-frame class changes.
    const idle = 160;
    let timer = 0;
    let last = 0;
    function finish(restore) {
      clearTimeout(timer);
      timer = 0;
      const panel = moving;
      if (!panel) return;
      moving = null;
      panel.removeAttribute("data-mac-scrolling");
      if (restore && fine.matches && panel.isConnected && panel.matches(":hover")) {
        illuminate(panel.querySelector(":is(" + controls + "):hover"));
      }
    }
    function settle() {
      const wait = idle - (performance.now() - last);
      if (wait > 0) timer = setTimeout(settle, Math.ceil(wait));
      else finish(true);
    }
    document.addEventListener("scroll", ({target}) => {
      if (target !== moving) {
        if (!(target instanceof HTMLElement) || target.matches("input,textarea,select")) return;
        finish(false);
        moving = target;
        if (current && moving.contains(current)) clear();
        moving.setAttribute("data-mac-scrolling", "");
      }
      last = performance.now();
      if (!timer) timer = setTimeout(settle, idle);
    }, {passive:true,capture:true});
    for (const type of ["blur","pagehide","aurora:viewchange"]) {
      window.addEventListener(type, () => finish(false));
    }
  }, {once:true});

  document.addEventListener("pointerover", enter, {passive:true});
  document.addEventListener("pointerout", event => {
    if (current && !(event.relatedTarget instanceof Node && current.contains(event.relatedTarget))) clear();
  }, {passive:true});
  for (const name of ["blur","resize","aurora:viewchange"]) window.addEventListener(name,clear);
  document.addEventListener("pointercancel", clear, {passive:true});
  fine.addEventListener("change",clear);
})();
