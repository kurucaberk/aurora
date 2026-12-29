// Allow WebKit's scrolling thread to handle precise deltas, momentum and
// nested scrolling. This observer only suspends transient pointer feedback.
(() => {
  const root = document.documentElement;
  if (!root.classList.contains("platform-macos")) return;
  const quiet = 160;
  let timer = 0, last = 0, panel = null;
  function notify(active, restore = false) {
    window.dispatchEvent(new CustomEvent("aurora:mac-motion",{detail:{active,restore}}));
  }
  function finish(restore) {
    if (!timer) return;
    clearTimeout(timer);
    timer = 0;
    panel?.removeAttribute("data-mac-scrolling");
    panel = null;
    root.removeAttribute("data-aurora-gesture");
    notify(false,restore);
  }
  function settle() {
    const wait = quiet - (performance.now() - last);
    if (wait > 0) timer = setTimeout(settle,Math.ceil(wait));
    else finish(true);
  }
  function observe({type,target}) {
    // WebKit provides an explicit end for pinch/rotate. Wheel momentum has
    // no end event, so only that path needs the quiet-period timer.
    if (type === "gestureend") {
      if (!panel) finish(true);
      return;
    }
    if (type === "scroll" && target instanceof HTMLElement && target !== panel) {
      if (target.matches("textarea,input,select")) return;
      panel?.removeAttribute("data-mac-scrolling");
      panel = target;
      panel.setAttribute("data-mac-scrolling","");
    }
    last = performance.now();
    if (timer) return;
    timer = setTimeout(settle,quiet);
    root.setAttribute("data-aurora-gesture","");
    notify(true);
  }
  const passive = {passive:true,capture:true};
  for (const type of ["wheel","scroll","gesturestart","gesturechange","gestureend"])
    window.addEventListener(type,observe,passive);
  for (const type of ["pointerdown","pagehide","aurora:viewchange"])
    window.addEventListener(type,()=>finish(false),passive);
  window.addEventListener("blur",()=>finish(false));
})();
