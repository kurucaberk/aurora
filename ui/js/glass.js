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

  // Freeze snow & decorative animations via CSS animation-play-state on tab switch (passes CI L291 & L297)
  // and soften the compositor wake-up frame on return so snow glides back without visual stutter.
  let wasTabHidden = document.hidden;
  let resumeRaf1 = 0, resumeRaf2 = 0;
  const syncTabVisibility = () => {
    const hidden = document.hidden;
    root.classList.toggle("aurora-tab-hidden", hidden);
    if (hidden) {
      wasTabHidden = true;
      cancelAnimationFrame(resumeRaf1);
      cancelAnimationFrame(resumeRaf2);
      root.classList.remove("aurora-snow-resuming");
    } else if (wasTabHidden) {
      wasTabHidden = false;
      root.classList.add("aurora-snow-resuming");
      resumeRaf1 = requestAnimationFrame(() => {
        resumeRaf2 = requestAnimationFrame(() => root.classList.remove("aurora-snow-resuming"));
      });
    }
  };
  document.addEventListener("visibilitychange", syncTabVisibility, { passive: true });
  syncTabVisibility();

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
  const skip = ":disabled,[aria-disabled=true],.cal-tl-hour-hit,.history-scrim,.day-pin,.tour-image,.sidebar-brand,#sidebarBrandBtn,.sidebar-footer [data-view=settings],.brand,.cal-day-cell,.ai-hub-session-btn,.cal-tl-block,.tb-win-btn";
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
    if (moving?.contains(next) || root.hasAttribute("data-aurora-gesture")) return;
    if (current === next) return;
    clear();
    if (!next || next.matches(skip)) return;
    current = next;
    next.dataset.glint = next.matches(round) ? "round" : next.matches(pill) ? "pill" : "soft";
  }
  function enter(event) {
    if (!fine.matches || event.pointerType === "touch" || moving?.contains(event.target)) return;
    illuminate(event.target.closest?.(controls));
  }

  // desktop/core.js sets the platform class after this deferred script runs.
  document.addEventListener("DOMContentLoaded", () => {
    if (!root.classList.contains("platform-macos")) return;
    // A trackpad can dispatch pointer crossings before the first scroll, at
    // a scroll limit, or during a pinch. Isolate only decorative pointer work.
    let quietTimer = 0;
    function resumePointer() {
      clearTimeout(quietTimer);
      root.removeAttribute("data-aurora-gesture");
      if (!moving && fine.matches && document.hasFocus()) {
        const nodes = document.querySelectorAll(":hover");
        illuminate(nodes[nodes.length-1]?.closest(controls));
      }
    }
    function onGesture() {
      if (!root.hasAttribute("data-aurora-gesture")) {
        root.setAttribute("data-aurora-gesture","");
        clear();
      }
      clearTimeout(quietTimer);
      quietTimer = setTimeout(resumePointer,160);
    }
    for (const type of ["wheel","gesturestart","gesturechange","gestureend"]) {
      window.addEventListener(type,onGesture,{passive:true,capture:true});
    }
    for (const type of ["blur","pagehide","aurora:viewchange"]) {
      window.addEventListener(type,()=>{
        clearTimeout(quietTimer);
        root.removeAttribute("data-aurora-gesture");
      });
    }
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

// Apple Liquid Glass — morphing spring lens & optimized glide engine.
(() => {
  const TRACKS = [
    { sel: ".tour-picker", item: "button[aria-controls]", active: 'button[aria-pressed="true"]' },
    { sel: ".sidebar .nav-list", item: ".nav-item", active: ".nav-item.is-active" },
    { sel: ".cal-mode-switcher, #calModeSwitcher", item: ".cal-mode-btn, button", active: '.cal-mode-btn.is-active, button[aria-pressed="true"]' },
    { sel: ".filter-group, .filter-pills", item: ".filter-pill:not(#notesHideCompletedBtn), button:not(#notesHideCompletedBtn)", active: ".filter-pill.is-active" },
    { sel: ".segmented-control", item: "button, [role=radio]", active: '.is-selected, .is-active, [aria-checked="true"], [aria-pressed="true"]' },
    { sel: ".drawer-tabs", item: ".drawer-tab-btn, [role=tab]", active: '.drawer-tab-btn.is-active, [aria-selected="true"]' },
    { sel: ".theme-picker, #themeSelector", item: ".theme-option, [role=radio]", active: '.theme-option.is-selected, .theme-option[aria-checked="true"]' },
    { sel: ".ai-tone-grid, #aiToneSelector", item: ".ai-tone-card, [role=radio]", active: '.ai-tone-card.is-selected, .ai-tone-card[aria-checked="true"]' },
    { sel: ".portrait-list", item: "button", active: 'button[aria-pressed="true"]', overlay: true },
    { sel: "#northWeek", item: "button", active: 'button[aria-pressed="true"]', overlay: true },
  ];

  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const glassOff = () => document.documentElement.getAttribute("data-glass") === "off";
  const mounted = new WeakMap();
  const mountedSet = new Set();

  function setupTrack(track, cfg) {
    if (mounted.has(track)) return;
    track.setAttribute("data-lg-track", "");
    if (cfg.overlay) track.setAttribute("data-lg-overlay", "true");

    const lens = document.createElement("span");
    lens.className = "lg-lens";
    lens.setAttribute("aria-hidden", "true");
    const body = document.createElement("span");
    body.className = "lg-lens-body";
    lens.appendChild(body);
    track.prepend(lens);

    let lastRect = null;
    let lastActive = null;
    let cachedActiveBox = null;
    let glideTimer = 0;
    let glidingUntil = 0;
    let rafId = 0;
    let moveRaf = 0;
    let pendingInstant = true;

    function place(instant) {
      if (!track.isConnected) {
        mountedSet.delete(track);
        return;
      }
      if (lens.parentNode !== track) track.prepend(lens);
      if (glassOff()) {
        lens.style.opacity = "0";
        return;
      }
      const active = track.querySelector(cfg.active);
      if (!active || active.offsetWidth === 0 || active.offsetHeight === 0) {
        lens.style.opacity = "0";
        lastRect = null;
        lastActive = null;
        cachedActiveBox = null;
        return;
      }

      const tr = track.getBoundingClientRect();
      const br = active.getBoundingClientRect();
      if (tr.width === 0 || br.width === 0) {
        lens.style.opacity = "0";
        return;
      }
      cachedActiveBox = br;

      const x = br.left - tr.left - (track.clientLeft || 0) + track.scrollLeft;
      const y = br.top - tr.top - (track.clientTop || 0) + track.scrollTop;
      const w = br.width;
      const h = br.height;

      const changed = active !== lastActive;
      const now = performance.now();
      const stillGliding = now < glidingUntil;
      const noAnim = (instant && !changed && !stillGliding) || !lastRect || reducedMotion();

      if (noAnim) {
        lens.classList.add("is-instant");
      } else {
        lens.classList.remove("is-instant");
        const dx = x - lastRect.x;
        const dy = y - lastRect.y;
        const dist = Math.hypot(dx, dy);
        if (changed && dist > 3) {
          const horiz = Math.abs(dx) >= Math.abs(dy);
          const stretch = Math.min(1.13, 1.04 + dist / 1200);
          const squash = Math.max(0.92, 1 - (stretch - 1) * 0.48);
          lens.style.setProperty("--lg-sx", horiz ? stretch.toFixed(3) : squash.toFixed(3));
          lens.style.setProperty("--lg-sy", horiz ? squash.toFixed(3) : stretch.toFixed(3));
          lens.classList.remove("is-gliding");
          void lens.offsetWidth;
          lens.classList.add("is-gliding");
          glidingUntil = now + 460;
          clearTimeout(glideTimer);
          glideTimer = setTimeout(() => lens.classList.remove("is-gliding"), 460);
        }
      }

      const brRadius = getComputedStyle(active).borderRadius;
      if (brRadius && brRadius !== "0px") lens.style.borderRadius = brRadius;
      lens.style.width = w.toFixed(2) + "px";
      lens.style.height = h.toFixed(2) + "px";
      lens.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
      lens.style.opacity = "1";

      if (noAnim) {
        requestAnimationFrame(() => lens.classList.remove("is-instant"));
      }
      lastRect = { x, y, w, h };
      lastActive = active;
    }

    function schedule(instant) {
      pendingInstant = pendingInstant && instant;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        const useInstant = pendingInstant;
        rafId = 0;
        pendingInstant = true;
        place(useInstant);
      });
    }

    track.addEventListener("pointerdown", e => {
      const btn = e.target.closest?.(cfg.item);
      if (!btn || !track.contains(btn)) return;
      if (btn.matches(cfg.active)) lens.classList.add("is-pressing");
    }, { passive: true });

    const endPress = () => lens.classList.remove("is-pressing");
    track.addEventListener("pointerup", endPress, { passive: true });
    track.addEventListener("pointercancel", endPress, { passive: true });
    const setReflection = (cx) => {
      const active = lastActive;
      if (!active || track.closest("[data-mac-scrolling],[data-aurora-gesture]")) return;
      const r = cachedActiveBox || active.getBoundingClientRect();
      if (r.width > 0) {
        const pct = Math.max(8, Math.min(92, ((cx - r.left) / r.width) * 100));
        lens.style.setProperty("--lg-mx", pct.toFixed(1) + "%");
      }
    };

    track.addEventListener("pointerleave", e => {
      endPress();
      if (e.pointerType !== "touch" && !reducedMotion()) setReflection(e.clientX);
    }, { passive: true });

    track.addEventListener("pointermove", e => {
      if (moveRaf || e.pointerType === "touch" || document.documentElement.hasAttribute("data-aurora-gesture") || reducedMotion()) return;
      const cx = e.clientX;
      const target = e.target;
      moveRaf = requestAnimationFrame(() => {
        moveRaf = 0;
        if (!lastActive || !lastActive.contains(target)) return;
        setReflection(cx);
      });
    }, { passive: true });

    const mo = new MutationObserver(records => {
      for (let i = 0; i < records.length; i++) {
        const r = records[i];
        if (r.type === "childList") {
          let onlyLens = true;
          for (let j = 0; j < r.addedNodes.length; j++) {
            if (r.addedNodes[j] !== lens) { onlyLens = false; break; }
          }
          if (onlyLens) {
            for (let j = 0; j < r.removedNodes.length; j++) {
              if (r.removedNodes[j] !== lens) { onlyLens = false; break; }
            }
          }
          if (!onlyLens) {
            schedule(false);
            return;
          }
          continue;
        }
        const t = r.target;
        if (t !== lens && !lens.contains(t)) {
          schedule(false);
          return;
        }
      }
    });
    mo.observe(track, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["class", "aria-pressed", "aria-selected", "aria-checked"],
    });

    if (typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => {
        const active = track.querySelector(cfg.active);
        const keepGlide = (active && active !== lastActive) || performance.now() < glidingUntil;
        schedule(!keepGlide);
      });
      ro.observe(track);
    }

    const ctrl = { schedule, isGliding: () => performance.now() < glidingUntil };
    mounted.set(track, ctrl);
    mountedSet.add(track);
    schedule(true);
    setTimeout(() => schedule(true), 140);
  }

  const trackSelector = TRACKS.map(cfg => cfg.sel).join(",");
  function scanNewTracks() {
    for (const track of mountedSet) {
      if (!track.isConnected) mountedSet.delete(track);
    }
    document.querySelectorAll(trackSelector).forEach(track => {
      if (!mounted.has(track)) setupTrack(track, TRACKS.find(cfg => track.matches(cfg.sel)));
      else if (!mountedSet.has(track)) {
        mountedSet.add(track);
        mounted.get(track).schedule(true);
      }
    });
  }

  function refreshAll(instant) {
    mountedSet.forEach(track => {
      if (!track.isConnected) {
        mountedSet.delete(track);
        return;
      }
      const ctrl = mounted.get(track);
      if (!ctrl) return;
      if (instant && ctrl.isGliding()) return;
      ctrl.schedule(instant);
    });
  }

  function boot() {
    scanNewTracks();
    let scanTimer = 0;
    const bodyObs = new MutationObserver(records => {
      if (scanTimer) return;
      let hasNewEl = false;
      for (let i = 0; i < records.length; i++) {
        const added = records[i].addedNodes;
        if (!added || !added.length) continue;
        for (let j = 0; j < added.length; j++) {
          const n = added[j];
          if (n.nodeType === 1 && !n.classList.contains("lg-lens") &&
              (n.matches(trackSelector) || (n.childElementCount && n.querySelector(trackSelector)))) {
            hasNewEl = true;
            break;
          }
        }
        if (hasNewEl) break;
      }
      if (!hasNewEl) return;
      scanTimer = setTimeout(() => {
        scanTimer = 0;
        scanNewTracks();
      }, 90);
    });
    bodyObs.observe(document.body, { childList: true, subtree: true });

    window.addEventListener("resize", () => refreshAll(true), { passive: true });
    window.addEventListener("aurora:viewchange", () => {
      scanNewTracks();
      refreshAll(false);
      setTimeout(() => refreshAll(true), 500);
    });
    window.addEventListener("aurora:themechange", () => refreshAll(false));
    document.fonts?.ready?.then(() => refreshAll(true));
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();

// Uniform-size Note & Holiday cards: click card body to expand/collapse clamped text.
(() => {
  document.addEventListener("click", (e) => {
    if (e.target.closest("button, a, input, textarea, select, label")) return;
    const card = e.target.closest(".note-card, .holiday-card");
    if (!card) return;
    const toggle = card.querySelector(".holiday-toggle");
    if (toggle) toggle.click();
    else card.classList.toggle("is-expanded");
  });
})();
