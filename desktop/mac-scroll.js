// WKWebView scrolls a wheel gesture asynchronously, unlike a scrollbar drag.
// Send vertical pixel deltas to the same DOM offset as the scrollbar. macOS
// already supplies acceleration and momentum, including fractional tail events.
(() => {
  if (!document.documentElement.classList.contains("platform-macos")) return;
  const main = document.getElementById("mainContent");
  if (!main) return;
  let owner = null, remainder = 0, timer = 0;

  function release() {
    clearTimeout(timer);
    owner?.removeAttribute("data-mac-scroll-input");
    owner = null;
    remainder = 0;
  }

  function scrollPanel(target) {
    for (let el = target; el && main.contains(el); el = el.parentElement) {
      if (el.clientHeight && el.scrollHeight > el.clientHeight &&
          /^(auto|scroll|overlay)$/.test(getComputedStyle(el).overflowY)) return el;
      if (el === main) break;
    }
    return null;
  }

  function vertical(event) {
    if (event.defaultPrevented || !event.cancelable || event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
        !event.deltaY || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (owner && (!owner.contains(target) || !owner.isConnected || !owner.clientHeight)) release();
    if (!owner && target.closest("select,textarea,input[type=range],input[type=number],[contenteditable=true],[role=listbox]")) return;
    let panel = owner || scrollPanel(target);
    // Allow a nested list at its limit to scroll its parent, except when
    // the list explicitly contains overscroll (e.g. the chat transcript).
    while (panel && panel !== main) {
      const edge = event.deltaY < 0 ? panel.scrollTop <= 0
        : panel.scrollTop + panel.clientHeight >= panel.scrollHeight;
      if (!edge || /^(contain|none)$/.test(getComputedStyle(panel).overscrollBehaviorY)) break;
      const parent = scrollPanel(panel.parentElement);
      if (!parent) break;
      panel = parent;
    }
    if (!panel) return;
    if (owner !== panel) {
      release();
      owner = panel;
      owner.setAttribute("data-mac-scroll-input", "");
    }
    event.preventDefault();
    if (!event.defaultPrevented) { release(); return; }
    clearTimeout(timer);
    timer = setTimeout(release, 180);
    // Accumulate the subpixel tail on WebKit versions with integral scrollTop.
    remainder += event.deltaY;
    const pixels = Math.trunc(remainder);
    if (pixels) {
      remainder -= pixels;
      owner.scrollTop += pixels;
    }
  }

  // Only the planner, never the whole document or native window. Scrollbar
  // drags, keyboard, zoom, horizontal navigation and line wheels stay native.
  main.addEventListener("wheel", vertical, {passive:false});
  main.addEventListener("pointerdown", release, {capture:true, passive:true});
  for (const name of ["blur","pagehide","aurora:viewchange"]) window.addEventListener(name,release);
})();
