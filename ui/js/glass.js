// One pointer listener for real controls, including controls mounted after navigation.
(() => {
  const fine = matchMedia("(hover: hover) and (pointer: fine)");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const controls = "button,a[href],[role=button],[role=tab],.cal-day-cell,summary";
  let target, frame = 0, x, y;
  function clear() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    if (!target) return;
    target.removeAttribute("data-glint");
    target.style.removeProperty("--shine-x");
    target.style.removeProperty("--shine-y");
    target = null;
  }
  function paint() {
    frame = 0;
    if (!target?.isConnected) return clear();
    const box = target.getBoundingClientRect();
    if (x < box.left || x > box.right || y < box.top || y > box.bottom) return clear();
    target.style.setProperty("--shine-x", Math.round(x - box.left) + "px");
    target.style.setProperty("--shine-y", Math.round(y - box.top) + "px");
    target.setAttribute("data-glint", "");
  }
  document.addEventListener("pointermove", event => {
    if (event.pointerType === "touch" || !fine.matches || reduced.matches) return;
    const control = event.target.closest?.(controls);
    if (control !== target) clear();
    if (!control || control.matches(":disabled,[aria-disabled=true],.cal-tl-hour-hit,.history-scrim,.day-pin,.tour-image")) return;
    target = control;
    x = event.clientX;
    y = event.clientY;
    if (!frame) frame = requestAnimationFrame(paint);
  }, {passive:true});
  document.addEventListener("scroll", clear, {capture:true,passive:true});
  document.documentElement.addEventListener("pointerleave", clear);
  for (const name of ["blur","resize","aurora:viewchange"]) window.addEventListener(name, clear);
  fine.addEventListener("change", clear);
  reduced.addEventListener("change", clear);
})();
