/**
 * Aurora Desktop Core Context
 * Shared desktop state, icons, performance/sleep controls, overlay manager, and view history.
 */
(() => {
  if (!document.documentElement.classList.contains("desktop-app")) {
    document.documentElement.classList.add("desktop-app");
  }
  const IS_MAC = /Mac|Macintosh|MacIntel|MacPPC|Mac68K/i.test(navigator.platform || navigator.userAgent || "");
  if (IS_MAC) {
    const root = document.documentElement;
    root.classList.add("platform-macos");
    // Keep both navigation layers in the same layout during live WKWebView resizing.
    const syncMacBar = () => {
      const width = window.innerWidth;
      root.classList.toggle("mac-rail", width >= 1100);
      root.classList.toggle("mac-wide", width >= 1531);
      root.classList.toggle("mac-small-actions", (width >= 769 && width <= 970) || (width >= 1100 && width <= 1250));
      root.classList.toggle("mac-small-brand", width >= 769 && width <= 860);
    };
    syncMacBar();
    window.addEventListener("resize", syncMacBar, {passive:true});
  }

  // Strip one-time desktop auth token from URL now that the HttpOnly cookie is set
  try {
    if (window.location.search.includes("desktop=")) {
      history.replaceState(null, "", window.location.pathname + window.location.hash);
    }
  } catch (_) {}

  let _apiReady = false;
  let _isSleeping = false;
  let _deferredUpdateInfo = null;
  let _updateUpToDate = false;
  let _isUpdating = false;
  let _pointerMovedAfterReveal = false;

  const SVG_CHECK = `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5" opacity="0.22" fill="currentColor" stroke="none"></circle><path d="M8 12.5l2.8 2.8L16.5 9.5"></path></svg>`;
  const SVG_CLOSE = `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
  const SVG_REFRESH = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"></path><polyline points="21 3 21 9 15 9"></polyline></svg>`;
  const SVG_DOWNLOAD = `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`;
  const SVG_SPARKLE = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z"></path><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"></path></svg>`;
  const SVG_BOLT = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`;
  const SVG_FOLDER = `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>`;
  const SVG_FILE = `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`;
  const SVG_IMAGE = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"></rect><circle cx="8.5" cy="9.5" r="1.5"></circle><polyline points="21 15 16 10 5 20"></polyline></svg>`;
  const SVG_CLIPBOARD = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="4" rx="1"></rect><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path></svg>`;
  const SVG_COPY = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`;
  const SVG_EDIT = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>`;
  const SVG_EXTERNAL = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg>`;
  const SVG_PIN = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="17" x2="12" y2="22"></line><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"></path></svg>`;
  const SVG_RAIN = `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 13v8"></path><path d="M8 13v8"></path><path d="M12 15v8"></path><path d="M20 16.58A5 5 0 0 0 18 7h-1.26A8 8 0 1 0 4 15.25"></path></svg>`;
  const SVG_WIND = `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.59 4.59A2 2 0 1 1 11 8H2"></path><path d="M12.59 19.41A2 2 0 1 0 14 16H2"></path><path d="M17.73 7.73A2.5 2.5 0 1 1 19.5 12H2"></path></svg>`;
  const SVG_COFFEE = `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line></svg>`;
  const SVG_PULSE = `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline></svg>`;

  let _status = {
    version: "",
    githubRepo: "kurucaberk/aurora",
    isFrozen: false,
    alwaysOnTop: false,
    miniMode: false,
    isMaximized: false,
    closeToTray: true,
    notifyEnabled: true,
    autoBackup: true,
    clipboardWatch: true,
    ecoSleepOnBlur: true,
    autoUpdateCheck: true,
    opacity: 100,
    autoStart: false,
    hasTray: true,
    dataDir: "",
    vaultDir: "",
    focusStats: { date: "", minutes: 0, sessions: 0 },
    pinnedFiles: [],
  };

  function desktopBridge() {
    return typeof AuroraApi !== "undefined" && AuroraApi.desktop && AuroraApi.desktop.isAvailable()
      ? AuroraApi.desktop
      : null;
  }

  function showToast(msg) {
    if (typeof Toast !== "undefined" && typeof Toast.show === "function") {
      Toast.show(msg);
    }
  }

  function esc(str) {
    if (typeof escapeHtml === "function") return escapeHtml(str);
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function foldTr(str) {
    return String(str || "")
      .toLocaleLowerCase("tr-TR")
      .replace(/ı/g, "i")
      .replace(/ğ/g, "g")
      .replace(/ü/g, "u")
      .replace(/ş/g, "s")
      .replace(/ö/g, "o")
      .replace(/ç/g, "c");
  }

  function formatUpdateDateTr(info) {
    if (!info) return "";
    const iso = info.publishedAtIso || info.publishedAt || "";
    if (iso && iso.includes("T")) {
      const dt = new Date(iso);
      if (!Number.isNaN(dt.getTime())) {
        try {
          return new Intl.DateTimeFormat("tr-TR", {
            day: "numeric",
            month: "long",
            year: "numeric",
          }).format(dt);
        } catch (_) {}
      }
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(info.publishedAt || "")) && typeof DateUtils !== "undefined") {
      return DateUtils.formatShortTurkish(info.publishedAt) || info.publishedAt;
    }
    return String(info.publishedAt || "").trim();
  }

  // GitHub reports bytes. Network Information reports decimal megabits per second.
  function downloadEstimate(bytes, downlinkMbps, installSeconds = 0) {
    if (!(bytes > 0 && downlinkMbps > 0) || !Number.isFinite(bytes) || !Number.isFinite(downlinkMbps)) return "";
    const seconds = Math.ceil(bytes * 8 / (downlinkMbps * 1e6) + installSeconds);
    if (seconds < 60) return Math.max(1, seconds) + " sn";
    const minutes = Math.floor(seconds / 60);
    return minutes + " dk" + (seconds % 60 ? " " + (seconds % 60) + " sn" : "");
  }

  /* Sleep & Visual Performance Management */
  function getPerfModePref() {
    try {
      return localStorage.getItem("auroraPerfMode") || "auto";
    } catch {
      return "auto";
    }
  }

  function setSleepState(sleeping) {
    const mode = getPerfModePref();
    // Full effects profile keeps ambient animations running when unfocused
    const next = mode === "full" ? false : Boolean(sleeping);
    if (next === _isSleeping) return;
    _isSleeping = next;
    document.documentElement.classList.toggle("desktop-sleeping", next);
    if (!next) {
      window.dispatchEvent(new CustomEvent("aurora:wake"));
      ctx.updateStatusBar();
      ctx.updateNextEventPill();
    }
  }

  function applyPerfMode(mode) {
    if (window.AuroraPerf && typeof window.AuroraPerf.setMode === "function") {
      window.AuroraPerf.setMode(mode);
    } else {
      try {
        if (mode === "auto") localStorage.removeItem("auroraPerfMode");
        else localStorage.setItem("auroraPerfMode", mode);
      } catch (_) {}
      const isLite = mode === "lite";
      document.documentElement.classList.toggle("perf-lite", isLite);
      window.dispatchEvent(new CustomEvent("aurora:perfchange", { detail: { isLite, mode } }));
    }
    document.documentElement.classList.toggle("perf-full", mode === "full");
    if (mode === "full") {
      setSleepState(false);
    } else if (mode === "auto" && (!document.hasFocus() || document.hidden)) {
      setSleepState(true);
    }
    syncEcoUi();
  }

  function syncEcoUi() {
    const mode = getPerfModePref();
    document.documentElement.classList.toggle("perf-full", mode === "full");
    const isLite = document.documentElement.classList.contains("perf-lite");
    const sbEco = document.getElementById("sbEcoBtn");
    if (sbEco) {
      sbEco.innerHTML = mode === "full"
        ? `${SVG_SPARKLE}<span>Efektler: Tam</span>`
        : isLite
          ? `${SVG_BOLT}<span>Efektler: Tasarruf</span>`
          : `${SVG_SPARKLE}<span>Efektler: Dengeli</span>`;
      sbEco.classList.toggle("is-eco", isLite);
      sbEco.title = mode === "full"
        ? "Görsel efektler arka planda da tam kalitede çalışır — Değiştirmek için tıkla"
        : isLite
          ? "Düşük CPU tüketimi için görsel efektler azaltıldı — Değiştirmek için tıkla"
          : "Görsel efektler pencere açıkken çalışır, arka planda durur — Değiştirmek için tıkla";
    }
    const sel = document.getElementById("desktopPerfModeSelect");
    if (sel) sel.value = mode;
  }

  /* Overlay Coordinator (prevents overlapping drawers/popovers) */
  let _opacityOpen = false;

  function closeOpacityPopover() {
    _opacityOpen = false;
    document.getElementById("tbOpacityPopover")?.classList.add("is-hidden");
    document.getElementById("tbOpacityBtn")?.classList.remove("is-popover-open");
  }

  const PluginManager = {
    closeAll(except = "") {
      if (except !== "drawer" && ctx.WorkspaceDrawer && ctx.WorkspaceDrawer.isOpen) {
        ctx.WorkspaceDrawer.close();
      }
      if (except !== "pomodoro" && ctx.FocusStudio && ctx.FocusStudio.isOpen) {
        ctx.FocusStudio.closePopover();
      }
      if (except !== "zen" && ctx.FocusStudio && ctx.FocusStudio.zenOpen) {
        ctx.FocusStudio.closeZen();
      }
      if (except !== "opacity" && _opacityOpen) {
        closeOpacityPopover();
      }
      if (except !== "cmd" && typeof CommandPalette !== "undefined" && CommandPalette.isOpen) {
        CommandPalette.close();
      }
      if (except !== "chat") {
        const chatPanel = document.getElementById("auroraChatPanel");
        if (chatPanel && !chatPanel.classList.contains("is-hidden")) {
          document.getElementById("auroraChatCloseBtn")?.click();
        }
      }
    },
  };

  /* View Navigation History */
  const ViewHistory = {
    stack: [],
    index: -1,
    _navigating: false,

    push(view) {
      if (!view || this._navigating) return;
      if (this.stack[this.index] === view) return;
      this.stack = this.stack.slice(0, this.index + 1);
      this.stack.push(view);
      if (this.stack.length > 25) this.stack.shift();
      this.index = this.stack.length - 1;
      this.syncButtons();
    },

    back() {
      if (this.index <= 0 || typeof Router === "undefined") return;
      this.index -= 1;
      this._navigating = true;
      Router.navigate(this.stack[this.index]);
      this._navigating = false;
      this.syncButtons();
    },

    forward() {
      if (this.index >= this.stack.length - 1 || typeof Router === "undefined") return;
      this.index += 1;
      this._navigating = true;
      Router.navigate(this.stack[this.index]);
      this._navigating = false;
      this.syncButtons();
    },

    syncButtons() {
      const b = document.getElementById("tbBackBtn");
      const f = document.getElementById("tbForwardBtn");
      if (b) b.disabled = this.index <= 0;
      if (f) f.disabled = this.index >= this.stack.length - 1;
    },

    hookRouter() {
      if (typeof Router === "undefined" || Router.__desktopHooked) return;
      Router.__desktopHooked = true;
      const origNav = Router.navigate.bind(Router);
      Router.navigate = (view, opts) => {
        PluginManager.closeAll();
        const res = origNav(view, opts);
        this.push(Router.currentView || view);
        return res;
      };
      if (Router.currentView) this.push(Router.currentView);
    },
  };

  const ctx = {
    isMac: IS_MAC,
    get status() { return _status; },
    set status(v) { _status = v; },
    get apiReady() { return _apiReady; },
    set apiReady(v) { _apiReady = v; },
    get isSleeping() { return _isSleeping; },
    set isSleeping(v) { _isSleeping = v; },
    get deferredUpdateInfo() { return _deferredUpdateInfo; },
    set deferredUpdateInfo(v) { _deferredUpdateInfo = v; },
    get updateUpToDate() { return _updateUpToDate; },
    set updateUpToDate(v) { _updateUpToDate = v; },
    get isUpdating() { return _isUpdating; },
    set isUpdating(v) { _isUpdating = v; },
    get pointerMovedAfterReveal() { return _pointerMovedAfterReveal; },
    set pointerMovedAfterReveal(v) { _pointerMovedAfterReveal = v; },
    icons: {
      SVG_CHECK, SVG_CLOSE, SVG_REFRESH, SVG_DOWNLOAD, SVG_SPARKLE, SVG_BOLT,
      SVG_FOLDER, SVG_FILE, SVG_IMAGE, SVG_CLIPBOARD, SVG_COPY, SVG_EDIT,
      SVG_EXTERNAL, SVG_PIN, SVG_RAIN, SVG_WIND, SVG_COFFEE, SVG_PULSE,
    },
    desktopBridge,
    showToast,
    esc,
    foldTr,
    formatUpdateDateTr,
    downloadEstimate,
    getPerfModePref,
    setSleepState,
    applyPerfMode,
    syncEcoUi,
    closeOpacityPopover,
    PluginManager,
    ViewHistory,
    get opacityOpen() { return _opacityOpen; },
    set opacityOpen(v) { _opacityOpen = Boolean(v); },
    updateStatusBar: () => {},
    updateNextEventPill: () => {},
    receiveCapturedScreen: () => {},
  };
  window.__AURORA_DESKTOP_CTX__ = ctx;
})();
