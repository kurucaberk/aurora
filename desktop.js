/**
 * Aurora Desktop Bridge (PyWebView).
 * Manages custom titlebar, resize handles, status bar, Focus Studio, Smart Drawer,
 * clipboard capture banner, desktop settings, update modal, and global overlay coordination.
 */
(() => {
  if (!document.documentElement.classList.contains("desktop-app")) {
    document.documentElement.classList.add("desktop-app");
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
    version: "2.7.0",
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
    autoUpdateCheck: false,
    opacity: 100,
    autoStart: false,
    hasTray: true,
    dataDir: "",
    vaultDir: "",
    focusStats: { date: "", minutes: 0, sessions: 0 },
    pinnedFiles: [],
  };

  function getApi() {
    return window.pywebview && window.pywebview.api ? window.pywebview.api : null;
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

  function cleanUpdateNotes(rawNotes) {
    const raw = String(rawNotes || "").trim();
    if (!raw) return "";
    return raw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !/^\*{0,2}\s*full\s+changelog\s*\*{0,2}\s*:/i.test(l) && !/^#{1,4}\s*what'?s\s+changed\s*$/i.test(l))
      .map((l) => l.replace(/^#{1,4}\s*/, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/`([^`]+)`/g, "$1"))
      .join("\n")
      .trim();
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
      updateStatusBar();
      updateNextEventPill();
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
      if (except !== "drawer" && typeof WorkspaceDrawer !== "undefined" && WorkspaceDrawer.isOpen) {
        WorkspaceDrawer.close();
      }
      if (except !== "pomodoro" && typeof FocusStudio !== "undefined" && FocusStudio.isOpen) {
        FocusStudio.closePopover();
      }
      if (except !== "zen" && typeof FocusStudio !== "undefined" && FocusStudio.zenOpen) {
        FocusStudio.closeZen();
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

  /* Custom Frameless Titlebar */
  const ICON_MAX = `<svg width="11" height="11" viewBox="0 0 12 12"><rect x="2" y="2" width="8" height="8" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.35"/></svg>`;
  const ICON_RESTORE = `<svg width="11" height="11" viewBox="0 0 12 12"><rect x="1.8" y="3.5" width="6.5" height="6.5" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M3.8 3.5V2.5A1.2 1.2 0 0 1 5 1.3h4.5a1.2 1.2 0 0 1 1.2 1.2V7a1.2 1.2 0 0 1-1.2 1.2H8.3" fill="none" stroke="currentColor" stroke-width="1.25"/></svg>`;

  function mountTitlebar() {
    if (document.getElementById("auroraTitlebar")) return;

    const bar = document.createElement("header");
    bar.id = "auroraTitlebar";
    bar.className = "aurora-titlebar";
    bar.innerHTML = `
      <div class="tb-left" data-win-drag="1">
        <div class="tb-brand" data-win-drag="1">
          <img src="aurora-logo.png" alt="Aurora" class="tb-logo" draggable="false" />
          <div class="tb-brand-text" data-win-drag="1">
            <span class="tb-app-name">Aurora</span>
            <span class="tb-app-ver" id="tbAppVersion">v2.7.0</span>
          </div>
        </div>
        <div class="tb-nav-history">
          <button type="button" class="tb-nav-btn" id="tbBackBtn" title="Geri (Alt+←)" aria-label="Geri" disabled>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>
          <button type="button" class="tb-nav-btn" id="tbForwardBtn" title="İleri (Alt+→)" aria-label="İleri" disabled>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>
        </div>
        <button type="button" class="tb-next-event is-hidden" id="tbNextEventBtn" tabindex="-1" title="Sıradaki kaydı Takvim'de aç">
          <span class="tb-next-dot"></span>
          <span class="tb-next-text" id="tbNextEventText"></span>
        </button>
      </div>

      <div class="tb-center" id="tbDragCenter" data-win-drag="1"></div>

      <div class="tb-right">
        <div class="tb-tools">
          <button type="button" class="tb-tool-btn" tabindex="-1" id="tbPomoBtn" title="Odak Stüdyosu (Pomodoro + Ortam Sesleri + Zen)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"></circle><polyline points="12 9 12 13 15 15"></polyline><line x1="9" y1="2" x2="15" y2="2"></line></svg>
            <span class="tb-pomo-time" id="tbPomoBtnText">25:00</span>
          </button>

          <button type="button" class="tb-tool-btn" tabindex="-1" id="tbDrawerBtn" title="Çekmece (Ctrl+Shift+D / Ctrl+Alt+D)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"></rect><line x1="3" y1="10" x2="21" y2="10"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
            <span class="tb-tool-label">Çekmece</span>
          </button>

          <button type="button" class="tb-tool-btn" tabindex="-1" id="tbVisionSnapBtn" title="Ekranı Tara → Görsel AI (Ctrl+Alt+S) • Sağ tık: Panodaki görseli tara">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>
            <span class="tb-tool-label">Tara</span>
          </button>

          <button type="button" class="tb-tool-btn" tabindex="-1" id="tbOpacityBtn" title="Pencere Şeffaflığı (Ghost Mode)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor" opacity="0.35"></path></svg>
          </button>

          <button type="button" class="tb-tool-btn" tabindex="-1" id="tbMiniBtn" title="Mini Kompakt Mod">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><rect x="12" y="10" width="7" height="9" rx="1"></rect></svg>
          </button>

          <button type="button" class="tb-tool-btn" tabindex="-1" id="tbPinBtn" title="Her Zaman Üstte Tut">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="17" x2="12" y2="22"></line><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"></path></svg>
          </button>
        </div>

        <div class="tb-win-controls">
          <button type="button" class="tb-win-btn" tabindex="-1" id="tbMinBtn" title="Simge Durumuna Küçült" aria-label="Küçült">
            <svg width="12" height="12" viewBox="0 0 12 12"><line x1="2" y1="6.5" x2="10" y2="6.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
          </button>
          <button type="button" class="tb-win-btn" tabindex="-1" id="tbMaxBtn" title="Tam Ekran / Geri Yükle" aria-label="Büyüt">
            ${ICON_MAX}
          </button>
          <button type="button" class="tb-win-btn is-close" tabindex="-1" id="tbCloseBtn" title="Kapat" aria-label="Kapat">
            <svg width="12" height="12" viewBox="0 0 12 12"><path d="M2.5 2.5 L9.5 9.5 M9.5 2.5 L2.5 9.5" stroke="currentColor" stroke-width="1.45" stroke-linecap="round"/></svg>
          </button>
        </div>
      </div>
    `;

    document.body.prepend(bar);

    bar.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest("button, input, select, textarea, a")) return;
      const api = getApi();
      if (api && typeof api.start_drag === "function") {
        e.preventDefault();
        api.start_drag();
      }
    });

    bar.addEventListener("dblclick", (e) => {
      if (e.target.closest("button, input, select, textarea, a")) return;
      getApi()?.toggle_maximize();
    });

    document.getElementById("tbBackBtn")?.addEventListener("click", () => ViewHistory.back());
    document.getElementById("tbForwardBtn")?.addEventListener("click", () => ViewHistory.forward());

    document.getElementById("tbMinBtn")?.addEventListener("click", () => getApi()?.minimize());
    document.getElementById("tbMaxBtn")?.addEventListener("click", () => getApi()?.toggle_maximize());
    document.getElementById("tbCloseBtn")?.addEventListener("click", () => getApi()?.close_window());

    document.getElementById("tbPinBtn")?.addEventListener("click", async () => {
      const api = getApi();
      if (!api) return;
      const next = await api.toggle_on_top();
      syncPinState(Boolean(next));
      showToast(next ? "Pencere üstte sabitlendi" : "Üstte tutma kapatıldı");
    });

    document.getElementById("tbMiniBtn")?.addEventListener("click", async () => {
      const api = getApi();
      if (!api) return;
      const next = await api.toggle_mini_mode();
      syncMiniState(Boolean(next));
      showToast(next ? "Mini Odak Modu açıldı" : "Normal pencere boyutuna dönüldü");
    });

    const snapBtn = document.getElementById("tbVisionSnapBtn");
    snapBtn?.addEventListener("click", async () => {
      const api = getApi();
      if (!api) return;
      showToast("Ekran görüntüsü alınıyor...");
      const res = await api.capture_screen_for_vision();
      if (res && res.ok && res.dataUrl) receiveCapturedScreen(res.dataUrl);
      else showToast((res && res.error) || "Ekran görüntüsü alınamadı");
    });
    snapBtn?.addEventListener("contextmenu", async (e) => {
      e.preventDefault();
      const api = getApi();
      if (!api || !api.capture_clipboard_image) return;
      const res = await api.capture_clipboard_image();
      if (res && res.ok && res.dataUrl) {
        receiveCapturedScreen(res.dataUrl);
        showToast("Panodaki ekran görüntüsü Görsel AI'a aktarıldı");
      } else {
        showToast((res && res.error) || "Panoda görsel bulunamadı");
      }
    });
  }

  function syncPinState(active) {
    _status.alwaysOnTop = Boolean(active);
    document.getElementById("tbPinBtn")?.classList.toggle("is-active", _status.alwaysOnTop);
    const sw = document.getElementById("desktopPrefPin");
    if (sw) sw.checked = _status.alwaysOnTop;
  }

  function syncMiniState(active) {
    _status.miniMode = Boolean(active);
    document.documentElement.classList.toggle("desktop-mini", _status.miniMode);
    document.getElementById("tbMiniBtn")?.classList.toggle("is-active", _status.miniMode);
  }

  function syncMaxState(maximized) {
    _status.isMaximized = Boolean(maximized);
    document.documentElement.classList.toggle("desktop-maximized", _status.isMaximized);
    const maxBtn = document.getElementById("tbMaxBtn");
    if (maxBtn) {
      maxBtn.innerHTML = _status.isMaximized ? ICON_RESTORE : ICON_MAX;
      maxBtn.title = _status.isMaximized ? "Önceki Boyuta Geri Yükle" : "Tam Ekran Yap";
    }
  }

  function showSnapHint(zone) {
    let el = document.getElementById("auroraSnapIndicator");
    if (!zone) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement("div");
      el.id = "auroraSnapIndicator";
      el.className = "aurora-snap-indicator";
      document.body.appendChild(el);
    }
    const labels = { top: "Bırak: Tam Ekran", left: "Bırak: Sol Yarıya Yasla", right: "Bırak: Sağ Yarıya Yasla" };
    el.textContent = labels[zone] || "";
  }

  function mountResizeHandles() {
    if (document.querySelector(".aurora-resize-handle")) return;
    const edges = ["n", "s", "e", "w", "nw", "ne", "sw", "se"];
    const frag = document.createDocumentFragment();
    edges.forEach((edge) => {
      const handle = document.createElement("div");
      handle.className = `aurora-resize-handle edge-${edge}`;
      handle.setAttribute("aria-hidden", "true");
      handle.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        const api = getApi();
        if (!api || typeof api.start_resize !== "function") return;
        e.preventDefault();
        e.stopPropagation();
        document.documentElement.classList.add("is-resizing-window");
        api.start_resize(edge);
      });
      frag.appendChild(handle);
    });
    document.body.appendChild(frag);
  }

  /* Window Opacity Popover */
  function mountOpacityPopover() {
    if (document.getElementById("tbOpacityPopover")) return;
    const pop = document.createElement("div");
    pop.id = "tbOpacityPopover";
    pop.className = "tb-opacity-popover is-hidden";
    pop.innerHTML = `
      <div class="tb-opacity-head">
        <span>Pencere Şeffaflığı</span>
        <span id="tbOpacityVal">%100</span>
      </div>
      <input type="range" id="tbOpacitySlider" min="65" max="100" step="5" value="100" />
      <small style="font-size:11px;color:var(--muted);">Üstte sabitleyip not alırken arka ekranı görmeni sağlar.</small>
    `;
    document.body.appendChild(pop);

    const btn = document.getElementById("tbOpacityBtn");
    const slider = document.getElementById("tbOpacitySlider");
    const valEl = document.getElementById("tbOpacityVal");

    btn?.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = pop.classList.contains("is-hidden");
      if (willOpen) {
        PluginManager.closeAll("opacity");
        _opacityOpen = true;
        pop.classList.remove("is-hidden");
        btn.classList.add("is-popover-open");
      } else {
        closeOpacityPopover();
      }
    });

    slider?.addEventListener("input", async () => {
      const pct = Number(slider.value) || 100;
      if (valEl) valEl.textContent = `%${pct}`;
      btn?.classList.toggle("is-active", pct < 100);
      await getApi()?.set_opacity(pct);
    });

    document.addEventListener("click", (e) => {
      if (!pop.classList.contains("is-hidden") && !pop.contains(e.target) && !e.target.closest("#tbOpacityBtn")) {
        closeOpacityPopover();
      }
    });
  }

  /* Bottom Status Bar */
  function mountStatusBar() {
    if (document.getElementById("auroraStatusbar")) return;
    const bar = document.createElement("footer");
    bar.id = "auroraStatusbar";
    bar.className = "aurora-statusbar";
    bar.innerHTML = `
      <div class="sb-group sb-left">
        <button type="button" class="sb-item" id="sbVaultBtn" title="Obsidian uyumlu yerel veri klasörünü (AuroraKasa) aç">
          <span class="sb-live-dot"></span>
          ${SVG_FOLDER}<span>AuroraKasa</span>
        </button>
        <button type="button" class="sb-item" id="sbTodayBtn" title="Ana Sayfaya git">Bugün: 0/0</button>
      </div>

      <div class="sb-center">
        <button type="button" class="sb-item sb-update-btn" id="sbCheckUpdateBtn" title="Yeni Aurora sürümünü kontrol et">
          ${SVG_REFRESH}<span>Güncelleştirmeleri Denetle</span>
        </button>
      </div>

      <div class="sb-group sb-right">
        <button type="button" class="sb-item" id="sbEcoBtn" title="Görsel efekt profilini değiştir">${SVG_SPARKLE}<span>Efektler: Dengeli</span></button>
      </div>
    `;
    document.body.appendChild(bar);

    document.getElementById("sbVaultBtn")?.addEventListener("click", () => {
      getApi()?.open_vault_folder();
    });
    document.getElementById("sbTodayBtn")?.addEventListener("click", () => {
      if (typeof Router !== "undefined") Router.navigate("home");
    });

    document.getElementById("sbEcoBtn")?.addEventListener("click", () => {
      const cur = getPerfModePref();
      const next = cur === "auto" ? "lite" : cur === "lite" ? "full" : "auto";
      applyPerfMode(next);
      const labels = {
        auto: "Efektler: Dengeli (pencere açıkken çalışır)",
        lite: "Efektler: Tasarruf modu (düşük CPU)",
        full: "Efektler: Tam görünüm (her zaman açık)",
      };
      showToast(labels[next]);
    });

    const sbUpdBtn = document.getElementById("sbCheckUpdateBtn");
    sbUpdBtn?.addEventListener("click", async () => {
      if (_isUpdating || sbUpdBtn.disabled) return;
      window.__auroraAutoUpdateChecked = true;
      if (_deferredUpdateInfo && _deferredUpdateInfo.hasUpdate && _deferredUpdateInfo.downloadUrl) {
        await startDirectUpdate(_deferredUpdateInfo);
        return;
      }
      const api = getApi();
      if (!api || typeof api.check_for_updates !== "function") return;
      _updateUpToDate = false;
      sbUpdBtn.disabled = true;
      sbUpdBtn.classList.remove("is-up-to-date", "is-update-available");
      sbUpdBtn.innerHTML = `<span class="inline-spinner"></span><span>Denetleniyor...</span>`;
      try {
        const info = await api.check_for_updates("");
        if (!info || !info.ok) {
          showToast((info && info.error) || "Güncelleme kontrol edilemedi");
          setDeferredUpdateBadge(null);
          return;
        }
        if (info.hasUpdate && info.downloadUrl) {
          _updateUpToDate = false;
          setDeferredUpdateBadge(info);
          showStartupUpdatePopup(info);
        } else {
          _updateUpToDate = true;
          setDeferredUpdateBadge(null);
          showToast(`Güncelsiniz (v${info.currentVersion || _status.version})`);
        }
      } catch (_) {
        showToast("Güncelleme kontrol edilirken bağlantı hatası");
        setDeferredUpdateBadge(null);
      } finally {
        if (!_isUpdating) {
          sbUpdBtn.disabled = false;
          syncDeferredUpdateButton();
        }
      }
    });
  }

  async function startDirectUpdate(info) {
    if (_isUpdating || !info || !info.downloadUrl) return;
    const api = getApi();
    if (!api || typeof api.apply_update !== "function") return;
    _isUpdating = true;
    window.__auroraAutoUpdateChecked = true;
    document.getElementById("auroraUpdateModalBackdrop")?.remove();

    const sbUpdBtn = document.getElementById("sbCheckUpdateBtn");
    if (sbUpdBtn) {
      sbUpdBtn.disabled = true;
      sbUpdBtn.classList.remove("is-up-to-date");
      sbUpdBtn.classList.add("is-update-available");
      sbUpdBtn.innerHTML = `<span class="inline-spinner"></span><span>Güncelleme indiriliyor...</span>`;
      sbUpdBtn.title = "Yeni sürüm indiriliyor";
    }
    showToast(`Aurora v${info.latestVersion || ""} indiriliyor, lütfen bekleyin...`);

    try {
      const res = await api.apply_update(info.downloadUrl, info.assetName);
      if (res && res.ok) {
        if (sbUpdBtn) {
          sbUpdBtn.innerHTML = `${SVG_CHECK}<span>${res.restarting ? "Yeniden başlatılıyor..." : "İndirildi"}</span>`;
        }
        showToast(res.message || "Güncelleme uygulanıyor...");
        if (!res.restarting) {
          _isUpdating = false;
          if (sbUpdBtn) sbUpdBtn.disabled = false;
          syncDeferredUpdateButton();
        }
      } else {
        _isUpdating = false;
        if (sbUpdBtn) sbUpdBtn.disabled = false;
        setDeferredUpdateBadge(info);
        showToast((res && res.error) || "Güncelleme uygulanamadı");
      }
    } catch (_) {
      _isUpdating = false;
      if (sbUpdBtn) sbUpdBtn.disabled = false;
      setDeferredUpdateBadge(info);
      showToast("Güncelleme indirilirken bağlantı hatası");
    }
  }

  function syncDeferredUpdateButton() {
    const btn = document.getElementById("sbCheckUpdateBtn");
    if (!btn || btn.disabled || _isUpdating) return;
    if (_deferredUpdateInfo && _deferredUpdateInfo.hasUpdate && _deferredUpdateInfo.downloadUrl) {
      btn.classList.add("is-update-available");
      btn.classList.remove("is-up-to-date");
      btn.innerHTML = `<span class="sb-upd-dot" aria-hidden="true"></span><span>Yeni Güncelleme Var — Güncelle</span>`;
      btn.title = `Aurora v${_deferredUpdateInfo.latestVersion} hazır — Doğrudan güncellemek için tıkla`;
    } else if (_updateUpToDate) {
      btn.classList.remove("is-update-available");
      btn.classList.add("is-up-to-date");
      btn.innerHTML = `${SVG_CHECK}<span>Güncelsiniz</span>`;
      btn.title = `Aurora v${_status.version} güncel — Tekrar denetlemek için tıkla`;
    } else {
      btn.classList.remove("is-update-available", "is-up-to-date");
      btn.innerHTML = `${SVG_REFRESH}<span>Güncelleştirmeleri Denetle</span>`;
      btn.title = "Yeni Aurora sürümünü kontrol et";
    }
  }

  function setDeferredUpdateBadge(info) {
    if (info && info.ok && info.hasUpdate && info.downloadUrl) {
      _deferredUpdateInfo = info;
      _updateUpToDate = false;
    } else {
      _deferredUpdateInfo = null;
    }
    syncDeferredUpdateButton();
  }

  function setUpToDate() {
    _deferredUpdateInfo = null;
    _updateUpToDate = true;
    syncDeferredUpdateButton();
  }

  function updateStatusBar() {
    if (typeof DataStore !== "undefined" && DataStore.state && typeof DateUtils !== "undefined") {
      const today = DateUtils.toLocalDateStr();
      const todayItems = DataStore.getItemsByDate(today);
      const done = todayItems.filter((i) => i.completed).length;
      const todayBtn = document.getElementById("sbTodayBtn");
      if (todayBtn) todayBtn.textContent = `Bugün: ${done}/${todayItems.length}`;
    }

    syncEcoUi();
  }

  /* Next Upcoming Event Pill */
  function updateNextEventPill() {
    const btn = document.getElementById("tbNextEventBtn");
    const txt = document.getElementById("tbNextEventText");
    if (!btn || !txt || typeof DataStore === "undefined" || !DataStore.state || typeof DateUtils === "undefined") return;

    const now = new Date();
    const todayStr = DateUtils.toLocalDateStr(now);
    const items = DataStore.getAllItems()
      .filter((it) => it.date && !it.completed && !DateUtils.isTimePassed(it, now))
      .sort((a, b) => {
        const dc = a.date.localeCompare(b.date);
        if (dc !== 0) return dc;
        return (a.time || "99:99").localeCompare(b.time || "99:99");
      });

    if (!items.length) {
      btn.classList.add("is-hidden");
      return;
    }

    const next = items[0];
    const st = DateUtils.getTimeState(next, now).state;
    const when = next.date === todayStr
      ? (next.time ? `Bugün ${next.time}` : "Bugün")
      : `${DateUtils.formatFriendlyTurkish(next.date)}${next.time ? " " + next.time : ""}`;

    txt.textContent = `${when} • ${next.title}`;
    btn.classList.remove("is-hidden", "is-urgent", "is-soon");
    if (st === "urgent") btn.classList.add("is-urgent");
    else if (st === "soon") btn.classList.add("is-soon");
    btn.onclick = (e) => {
      e.stopPropagation();
      if (typeof CalendarView !== "undefined") CalendarView.focusDate(next.date);
      if (typeof Router !== "undefined") Router.navigate("calendar");
    };
  }

  /* Offline WebAudio Ambient Sound Synthesizer */
  const AmbientAudio = {
    ctx: null,
    activeType: "",
    gainNode: null,
    nodes: [],
    volume: 0.35,

    stop() {
      this.nodes.forEach((n) => {
        try { n.stop && n.stop(); } catch (_) {}
        try { n.disconnect && n.disconnect(); } catch (_) {}
      });
      this.nodes = [];
      this.activeType = "";
      this._syncButtons();
    },

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, Number(v)));
      if (this.gainNode && this.ctx) {
        this.gainNode.gain.setTargetAtTime(this.volume * 0.28, this.ctx.currentTime, 0.08);
      }
    },

    toggle(type) {
      if (this.activeType === type) return this.stop();
      this.play(type);
    },

    play(type) {
      this.stop();
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state === "suspended") this.ctx.resume();

      const ctx = this.ctx;
      const master = ctx.createGain();
      master.gain.value = this.volume * 0.28;
      master.connect(ctx.destination);
      this.gainNode = master;
      this.nodes.push(master);

      if (type === "drone") {
        [110, 164.81, 220].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          g.gain.value = idx === 0 ? 0.35 : idx === 1 ? 0.16 : 0.1;
          osc.connect(g);
          g.connect(master);
          osc.start();
          this.nodes.push(osc, g);
        });
      } else {
        const bufferSize = ctx.sampleRate * 3;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        if (type === "brown") {
          let lastOut = 0;
          for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            data[i] = (lastOut + 0.02 * white) / 1.02;
            lastOut = data[i];
            data[i] *= 3.2;
          }
        } else {
          let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
          for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
            b6 = white * 0.115926;
          }
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        if (type === "rain") {
          filter.type = "bandpass";
          filter.frequency.value = 1150;
          filter.Q.value = 0.55;
        } else if (type === "brown") {
          filter.type = "lowpass";
          filter.frequency.value = 420;
        } else {
          filter.type = "lowpass";
          filter.frequency.value = 880;
        }
        src.connect(filter);
        filter.connect(master);
        src.start();
        this.nodes.push(src, filter);
      }

      this.activeType = type;
      this._syncButtons();
    },

    _syncButtons() {
      document.querySelectorAll("[data-ambient-sound]").forEach((b) => {
        b.classList.toggle("is-active", b.getAttribute("data-ambient-sound") === this.activeType);
      });
    },
  };

  /* Focus Studio (Pomodoro, Ambient Audio & Zen Overlay) */
  const FocusStudio = {
    totalSec: 25 * 60,
    remainingSec: 25 * 60,
    running: false,
    timerId: null,
    isOpen: false,
    zenOpen: false,
    linkedTaskId: "",

    format(sec) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    },

    playChime() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        [523.25, 659.25, 783.99].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.16);
          gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + idx * 0.16 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.16 + 0.38);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.16);
          osc.stop(ctx.currentTime + idx * 0.16 + 0.4);
        });
      } catch (_) {}
    },

    mount() {
      if (document.getElementById("tbPomoPopover")) return;
      const pop = document.createElement("div");
      pop.id = "tbPomoPopover";
      pop.className = "tb-pomo-popover is-hidden";
      pop.innerHTML = `
        <div class="tb-pomo-head">
          <span>Odak Stüdyosu</span>
          <span class="tb-pomo-streak" id="tbPomoStreakBadge">Bugün 0 dk</span>
        </div>
        <div class="tb-pomo-display" id="tbPomoDisplay">25:00</div>
        <select id="tbPomoTaskSelect" class="field-input tb-pomo-task-select" aria-label="Odaklanılacak Görev">
          <option value="">Serbest Odaklanma</option>
        </select>
        <div class="tb-pomo-presets">
          <button type="button" class="tb-pomo-preset" data-pomo-min="5">5</button>
          <button type="button" class="tb-pomo-preset" data-pomo-min="15">15</button>
          <button type="button" class="tb-pomo-preset is-selected" data-pomo-min="25">25</button>
          <button type="button" class="tb-pomo-preset" data-pomo-min="45">45</button>
          <button type="button" class="tb-pomo-preset" data-pomo-min="60">60</button>
        </div>
        <div class="tb-pomo-actions">
          <button type="button" class="btn-primary" id="tbPomoStartBtn" style="padding:8px 10px;">Başlat</button>
          <button type="button" class="btn-soft" id="tbPomoResetBtn" style="padding:8px 10px;">Sıfırla</button>
          <button type="button" class="btn-soft" id="tbPomoZenBtn" title="Tam Ekran Zen Odak Perdesi" style="padding:8px 10px;">Zen</button>
        </div>
        <div class="tb-ambient-section">
          <div class="tb-ambient-head">
            <span>Çevrimdışı Ortam Sesi</span>
            <button type="button" class="btn-link" id="tbAmbientStopBtn" style="font-size:11px;padding:1px 6px;">Durdur</button>
          </div>
          <div class="tb-ambient-grid">
            <button type="button" class="tb-ambient-btn" data-ambient-sound="rain">${SVG_RAIN}<span>Yağmur</span></button>
            <button type="button" class="tb-ambient-btn" data-ambient-sound="brown">${SVG_WIND}<span>Rüzgar</span></button>
            <button type="button" class="tb-ambient-btn" data-ambient-sound="cafe">${SVG_COFFEE}<span>Kafe</span></button>
            <button type="button" class="tb-ambient-btn" data-ambient-sound="drone">${SVG_PULSE}<span>Nabız</span></button>
          </div>
          <div class="tb-volume-row">
            <span>Ses</span>
            <input type="range" id="tbAmbientVol" min="5" max="100" value="35" />
          </div>
        </div>
      `;
      document.body.appendChild(pop);

      const zen = document.createElement("div");
      zen.id = "auroraZenOverlay";
      zen.className = "aurora-zen-overlay is-hidden";
      zen.innerHTML = `
        <span class="zen-eyebrow">${SVG_SPARKLE}<span>Aurora Zen Odak Modu</span></span>
        <div class="zen-clock" id="zenClockDisplay">25:00</div>
        <p class="zen-task-title" id="zenTaskTitle">Serbest Odaklanma</p>
        <div class="zen-controls">
          <button type="button" class="btn-primary" id="zenStartBtn">Başlat</button>
          <button type="button" class="btn-soft" id="zenDoneTaskBtn" style="display:none;">${SVG_CHECK}<span>Görevi Tamamla</span></button>
          <button type="button" class="btn-soft" id="zenExitBtn">Odaktan Çık (Esc)</button>
        </div>
      `;
      document.body.appendChild(zen);

      document.getElementById("tbPomoBtn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        this.togglePopover();
      });

      pop.querySelectorAll("[data-pomo-min]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const mins = Number(btn.getAttribute("data-pomo-min")) || 25;
          this.stop();
          this.totalSec = mins * 60;
          this.remainingSec = this.totalSec;
          pop.querySelectorAll("[data-pomo-min]").forEach((b) => b.classList.toggle("is-selected", b === btn));
          this.render();
        });
      });

      document.getElementById("tbPomoTaskSelect")?.addEventListener("change", (e) => {
        this.linkedTaskId = e.target.value || "";
        this.render();
      });

      document.getElementById("tbPomoStartBtn")?.addEventListener("click", () => (this.running ? this.stop() : this.start()));
      document.getElementById("tbPomoResetBtn")?.addEventListener("click", () => {
        this.stop();
        this.remainingSec = this.totalSec;
        this.render();
      });
      document.getElementById("tbPomoZenBtn")?.addEventListener("click", () => {
        this.closePopover();
        this.openZen();
      });

      pop.querySelectorAll("[data-ambient-sound]").forEach((b) => {
        b.addEventListener("click", () => AmbientAudio.toggle(b.getAttribute("data-ambient-sound")));
      });
      document.getElementById("tbAmbientStopBtn")?.addEventListener("click", () => AmbientAudio.stop());
      document.getElementById("tbAmbientVol")?.addEventListener("input", (e) => {
        AmbientAudio.setVolume((Number(e.target.value) || 35) / 100);
      });

      document.getElementById("zenStartBtn")?.addEventListener("click", () => (this.running ? this.stop() : this.start()));
      document.getElementById("zenExitBtn")?.addEventListener("click", () => this.closeZen());
      document.getElementById("zenDoneTaskBtn")?.addEventListener("click", () => {
        if (this.linkedTaskId && typeof DataStore !== "undefined") {
          DataStore.updateItem(this.linkedTaskId, { completed: true });
          showToast("Bağlı görev tamamlandı işaretlendi");
          this.linkedTaskId = "";
          this.refreshTaskOptions();
          this.render();
        }
      });

      document.addEventListener("click", (e) => {
        if (this.isOpen && !pop.contains(e.target) && !e.target.closest("#tbPomoBtn")) {
          this.closePopover();
        }
      });

      this.refreshTaskOptions();
      this.render();
    },

    togglePopover() {
      const pop = document.getElementById("tbPomoPopover");
      if (!pop) return;
      if (this.isOpen) {
        this.closePopover();
        return;
      }
      PluginManager.closeAll("pomodoro");
      this.isOpen = true;
      this.refreshTaskOptions();
      pop.classList.remove("is-hidden");
      document.getElementById("tbPomoBtn")?.classList.add("is-active");
    },

    closePopover() {
      this.isOpen = false;
      document.getElementById("tbPomoPopover")?.classList.add("is-hidden");
      document.getElementById("tbPomoBtn")?.classList.remove("is-active");
    },

    openZen() {
      PluginManager.closeAll("zen");
      this.zenOpen = true;
      document.getElementById("auroraZenOverlay")?.classList.remove("is-hidden");
      this.render();
    },

    closeZen() {
      this.zenOpen = false;
      document.getElementById("auroraZenOverlay")?.classList.add("is-hidden");
    },

    refreshTaskOptions() {
      const sel = document.getElementById("tbPomoTaskSelect");
      if (!sel || typeof DataStore === "undefined" || !DataStore.state || typeof DateUtils === "undefined") return;
      const today = DateUtils.toLocalDateStr();
      const pending = DataStore.getAllItems()
        .filter((it) => !it.completed && (!it.date || it.date >= today))
        .slice(0, 12);
      const prev = this.linkedTaskId;
      sel.innerHTML = `<option value="">Serbest Odaklanma</option>` + pending
        .map((it) => `<option value="${esc(it.id)}">${esc(it.title)}</option>`)
        .join("");
      if (prev && pending.some((it) => it.id === prev)) sel.value = prev;
      else this.linkedTaskId = "";
    },

    start() {
      if (this.running) return;
      if (this.remainingSec <= 0) this.remainingSec = this.totalSec;
      this.running = true;
      this.render();
      this.timerId = setInterval(async () => {
        this.remainingSec -= 1;
        if (this.remainingSec <= 0) {
          this.remainingSec = 0;
          this.stop();
          this.playChime();
          const mins = Math.round(this.totalSec / 60);
          const api = getApi();
          if (api && api.record_focus_minutes) {
            const updated = await api.record_focus_minutes(mins);
            if (updated) {
              _status.focusStats = updated;
              updateStatusBar();
            }
          }
          api?.send_notification("Odak Süresi Tamamlandı • Aurora", `${mins} dakikalık odak bloğunu tamamladın!`);
          showToast(`${mins} dakikalık odak bloğu tamamlandı`);
        }
        this.render();
      }, 1000);
    },

    stop() {
      this.running = false;
      clearInterval(this.timerId);
      this.timerId = null;
      this.render();
    },

    render() {
      const formatted = this.format(this.remainingSec);
      const btnText = document.getElementById("tbPomoBtnText");
      const display = document.getElementById("tbPomoDisplay");
      const zenClock = document.getElementById("zenClockDisplay");
      const startBtn = document.getElementById("tbPomoStartBtn");
      const zenStartBtn = document.getElementById("zenStartBtn");
      const tbBtn = document.getElementById("tbPomoBtn");
      const streak = document.getElementById("tbPomoStreakBadge");
      const zenTask = document.getElementById("zenTaskTitle");
      const zenDone = document.getElementById("zenDoneTaskBtn");

      if (btnText) btnText.textContent = formatted;
      if (display) display.textContent = formatted;
      if (zenClock) zenClock.textContent = formatted;
      if (startBtn) startBtn.textContent = this.running ? "Duraklat" : "Başlat";
      if (zenStartBtn) zenStartBtn.textContent = this.running ? "Duraklat" : "Başlat";
      if (tbBtn) tbBtn.classList.toggle("is-running", this.running);
      if (streak) streak.textContent = `Bugün ${(_status.focusStats && _status.focusStats.minutes) || 0} dk`;
      if (zenTask) {
        const item = this.linkedTaskId && typeof DataStore !== "undefined" && DataStore.state
          ? DataStore.getItemById(this.linkedTaskId)
          : null;
        zenTask.textContent = item ? `Odak Görevi: ${item.title}` : "Serbest Odaklanma";
        if (zenDone) zenDone.style.display = item && !item.completed ? "inline-flex" : "none";
      }
    },
  };

  /* Smart Workspace Drawer */
  const WorkspaceDrawer = {
    isOpen: false,
    activeTab: "all", // "all" | "text" | "link" | "image"
    searchQuery: "",
    items: [],
    editingId: "",
    _loaded: false,
    _loading: false,
    _renderedOnce: false,
    _scratchLoaded: false,
    _saveTimer: null,
    _highlightTimer: null,

    _syncGlobalSearch() {
      window.__AURORA_DRAWER_ITEMS__ = this.items;
      window.dispatchEvent(new CustomEvent("aurora:drawerchange"));
    },

    _resolveLocalDateTime(it) {
      let dateStr = "";
      let timeStr = "";
      let sortMs = 0;

      if (it && it.createdAt) {
        const dt = new Date(it.createdAt);
        if (!Number.isNaN(dt.getTime())) {
          sortMs = dt.getTime();
          if (typeof DateUtils !== "undefined") {
            dateStr = DateUtils.toLocalDateStr(dt);
            timeStr = `${DateUtils.pad(dt.getHours())}:${DateUtils.pad(dt.getMinutes())}`;
          } else {
            const p = (n) => String(n).padStart(2, "0");
            dateStr = `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
            timeStr = `${p(dt.getHours())}:${p(dt.getMinutes())}`;
          }
        }
      }

      if (!dateStr && it && typeof it.createdDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(it.createdDate)) {
        dateStr = it.createdDate;
      }
      if (!timeStr && it && typeof it.createdTime === "string" && /^\d{2}:\d{2}$/.test(it.createdTime)) {
        timeStr = it.createdTime;
      }
      if (!sortMs && dateStr) {
        const parsed = new Date(`${dateStr}T${timeStr || "00:00"}:00`);
        if (!Number.isNaN(parsed.getTime())) sortMs = parsed.getTime();
      }
      return { dateStr, timeStr, sortMs };
    },

    _sortItemsInPlace() {
      this.items.sort((a, b) => this._resolveLocalDateTime(b).sortMs - this._resolveLocalDateTime(a).sortMs);
    },

    mount() {
      if (document.getElementById("auroraWorkspaceDrawer")) return;

      // Hydrate immediately from server preload to avoid first-open network stall
      if (Array.isArray(window.__AURORA_PRELOAD__?.drawerItems)) {
        this.items = window.__AURORA_PRELOAD__.drawerItems.slice();
        this._sortItemsInPlace();
        this._loaded = true;
        this._syncGlobalSearch();
      }

      const drawer = document.createElement("aside");
      drawer.id = "auroraWorkspaceDrawer";
      drawer.className = "aurora-workspace-drawer";
      drawer.setAttribute("aria-label", "Çekmece");
      drawer.setAttribute("aria-hidden", "true");
      drawer.innerHTML = `
        <header class="drawer-header">
          <div class="drawer-title-wrap">
            <span class="drawer-title">Çekmece</span>
            <span class="drawer-count-pill" id="drwTotalBadge">0</span>
          </div>
          <button type="button" class="icon-action-btn" id="drawerCloseBtn" aria-label="Kapat" title="Kapat (Esc)">${SVG_CLOSE}</button>
        </header>

        <div class="drawer-top-controls">
          <div class="drawer-search-wrap">
            <svg class="drawer-search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            <input type="text" id="drawerSearchInput" class="drawer-search-input" placeholder="Çekmecede ara... (Ctrl+F)" />
            <button type="button" id="drawerSearchClearBtn" class="drawer-search-clear is-hidden" aria-label="Temizle">${SVG_CLOSE}</button>
          </div>

          <div class="drawer-tabs drawer-tabs-4" role="tablist">
            <button type="button" class="drawer-tab-btn is-active" data-drawer-tab="all" title="Tümü">
              <span>Tümü</span><span class="drawer-tab-count" id="drwCountAll">0</span>
            </button>
            <button type="button" class="drawer-tab-btn" data-drawer-tab="text" title="Metinler (Ctrl+1)">
              <span>Metin</span><span class="drawer-tab-count" id="drwCountText">0</span>
            </button>
            <button type="button" class="drawer-tab-btn" data-drawer-tab="link" title="Linkler (Ctrl+2)">
              <span>Link</span><span class="drawer-tab-count" id="drwCountLink">0</span>
            </button>
            <button type="button" class="drawer-tab-btn" data-drawer-tab="image" title="Görseller (Ctrl+3)">
              <span>Görsel</span><span class="drawer-tab-count" id="drwCountImage">0</span>
            </button>
          </div>

          <div class="drawer-composer" id="drawerCaptureBox">
            <input type="text" id="drawerTitleInput" class="drawer-composer-title" placeholder="Başlık (isteğe bağlı)" />
            <textarea id="drawerCaptureInput" class="drawer-capture-input" rows="3" placeholder="Yeni metin yaz, link veya görsel yapıştır..."></textarea>
            <input type="file" id="drawerImageFileInput" accept="image/*" class="is-hidden" />
            <div class="drawer-capture-actions">
              <div class="drawer-capture-left">
                <button type="button" class="drawer-mini-btn" id="drawerPickImageBtn" title="Bilgisayardan görsel ekle">${SVG_IMAGE}<span>Görsel</span></button>
                <button type="button" class="drawer-mini-btn" id="drawerSmartPasteBtn" title="Pano Geçmişini Aç (Win+V) veya Panodan Yapıştır">${SVG_CLIPBOARD}<span>Pano</span></button>
              </div>
              <button type="button" class="btn-primary drawer-save-btn" id="drawerAddBtn" title="Kaydet (Ctrl+Enter)">Kaydet</button>
            </div>
          </div>
        </div>

        <div class="drawer-body" id="drawerItemsList"></div>

        <details class="drawer-footer-extras" id="drawerExtrasDetails">
          <summary><span class="ui-inline-row">${SVG_PIN}<span>Karalama & Sabit Dosyalar</span></span><span>▾</span></summary>
          <textarea id="drawerScratchInput" class="drawer-scratchpad" placeholder="Hızlı karalama (AuroraKasa/Karalama.md)..."></textarea>
          <div style="display:flex;gap:6px;">
            <button type="button" class="drawer-mini-btn" id="drawerPinFileBtn">+ Dosya</button>
            <button type="button" class="drawer-mini-btn" id="drawerPinFolderBtn">+ Klasör</button>
          </div>
          <div id="drawerPinList" class="drawer-pin-list"></div>
        </details>
      `;
      document.body.appendChild(drawer);

      document.getElementById("tbDrawerBtn")?.addEventListener("click", () => this.toggle());
      document.getElementById("drawerCloseBtn")?.addEventListener("click", () => this.close());

      drawer.querySelectorAll("[data-drawer-tab]").forEach((btn) => {
        btn.addEventListener("click", () => this.setTab(btn.getAttribute("data-drawer-tab")));
      });

      const searchEl = document.getElementById("drawerSearchInput");
      const clearBtn = document.getElementById("drawerSearchClearBtn");
      searchEl?.addEventListener("input", () => {
        this.searchQuery = searchEl.value.trim();
        clearBtn?.classList.toggle("is-hidden", !this.searchQuery);
        this.renderItems();
      });
      clearBtn?.addEventListener("click", () => {
        this.searchQuery = "";
        if (searchEl) searchEl.value = "";
        clearBtn.classList.add("is-hidden");
        this.renderItems();
        searchEl?.focus();
      });

      const titleInp = document.getElementById("drawerTitleInput");
      const capInput = document.getElementById("drawerCaptureInput");
      titleInp?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          capInput?.focus();
        }
      });
      capInput?.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          this.submitFromComposer();
        }
      });
      document.getElementById("drawerAddBtn")?.addEventListener("click", () => this.submitFromComposer());

      document.getElementById("drawerSmartPasteBtn")?.addEventListener("click", () => this.openWindowsClipboardHistory());
      document.getElementById("drawerPickImageBtn")?.addEventListener("click", () => {
        document.getElementById("drawerImageFileInput")?.click();
      });
      document.getElementById("drawerImageFileInput")?.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (file) this.saveImageFile(file);
      });

      // Drag-and-drop handler for images, URLs, and plain text
      drawer.addEventListener("dragover", (e) => {
        e.preventDefault();
        drawer.classList.add("is-drag-over");
      });
      drawer.addEventListener("dragleave", () => drawer.classList.remove("is-drag-over"));
      drawer.addEventListener("drop", (e) => {
        e.preventDefault();
        drawer.classList.remove("is-drag-over");
        const file = e.dataTransfer?.files?.[0];
        if (file && file.type.startsWith("image/")) {
          this.saveImageFile(file);
          return;
        }
        const txt = e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text/plain") || "";
        if (txt.trim()) this.savePayload({ text: txt.trim() });
      });

      // Preserve native clipboard shortcuts inside inputs while intercepting pasted images
      document.addEventListener(
        "paste",
        (e) => {
          if (!this.isOpen) return;
          const active = document.activeElement;
          const isEditingField = Boolean(
            active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)
          );
          if (isEditingField && !drawer.contains(active)) return;

          const items = e.clipboardData?.items;
          if (items) {
            for (const it of items) {
              if (it.type && it.type.startsWith("image/")) {
                e.preventDefault();
                e.stopImmediatePropagation();
                const file = it.getAsFile();
                if (file) this.saveImageFile(file);
                return;
              }
            }
          }

          if (isEditingField) return;

          const pastedText = e.clipboardData?.getData("text/plain") || "";
          if (pastedText.trim()) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.savePayload({ text: pastedText.trim() });
          }
        },
        true
      );

      const extrasEl = document.getElementById("drawerExtrasDetails");
      extrasEl?.addEventListener("toggle", () => {
        if (extrasEl.open && !this._scratchLoaded) {
          this._scratchLoaded = true;
          this.loadScratchpad();
          this.renderPins();
        }
      });

      const scratch = document.getElementById("drawerScratchInput");
      scratch?.addEventListener("input", () => {
        clearTimeout(this._saveTimer);
        this._saveTimer = setTimeout(() => getApi()?.save_scratchpad(scratch.value), 350);
      });
      document.getElementById("drawerPinFileBtn")?.addEventListener("click", async () => {
        const res = await getApi()?.pick_pinned_item("file");
        if (res && res.ok) {
          _status.pinnedFiles = res.pinnedFiles || [];
          this.renderPins();
          showToast(`Sabitlendi: ${res.item.name}`);
        }
      });
      document.getElementById("drawerPinFolderBtn")?.addEventListener("click", async () => {
        const res = await getApi()?.pick_pinned_item("folder");
        if (res && res.ok) {
          _status.pinnedFiles = res.pinnedFiles || [];
          this.renderPins();
          showToast(`Sabitlendi: ${res.item.name}`);
        }
      });

      // Dismiss drawer on outside click
      document.addEventListener("mousedown", (e) => {
        if (!this.isOpen) return;
        const target = e.target;
        if (
          drawer.contains(target) ||
          target.closest("#tbDrawerBtn") ||
          target.closest("#drawerLightbox") ||
          target.closest("#toast") ||
          target.closest("#auroraUpdateModalBackdrop")
        ) {
          return;
        }
        this.close();
      });

      // Refresh drawer action buttons when AI status changes
      window.addEventListener("aurora:aistatus", () => {
        if (this._renderedOnce) this.renderItems();
      });

      // Pre-render drawer list during idle time for zero-jank first open
      const warmRender = () => {
        if (this._loaded) {
          this.renderItems();
        } else {
          this.fetchItems(true);
        }
      };
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(warmRender, { timeout: 350 });
      } else {
        setTimeout(warmRender, 120);
      }
    },

    setTab(tab) {
      if (!["all", "text", "link", "image"].includes(tab)) return;
      this.activeTab = tab;
      document.querySelectorAll("[data-drawer-tab]").forEach((b) => {
        b.classList.toggle("is-active", b.getAttribute("data-drawer-tab") === tab);
      });
      this.renderItems();
    },

    async fetchItems(renderNow = true) {
      if (this._loading) return;
      this._loading = true;
      try {
        const res = await fetch("/api/drawer");
        if (!res.ok) return;
        const data = await res.json();
        this.items = Array.isArray(data.items) ? data.items : [];
        this._sortItemsInPlace();
        this._loaded = true;
        this._syncGlobalSearch();
        if (renderNow) {
          this.renderItems();
        }
      } catch (_) {
      } finally {
        this._loading = false;
      }
    },

    async submitFromComposer() {
      const titleInp = document.getElementById("drawerTitleInput");
      const capInp = document.getElementById("drawerCaptureInput");
      const title = (titleInp?.value || "").trim();
      const text = (capInp?.value || "").trim();
      if (!text && !title) {
        capInp?.focus();
        return;
      }
      if (titleInp) titleInp.value = "";
      if (capInp) capInp.value = "";
      await this.savePayload({ title, text: text || title });
      capInp?.focus();
    },

    async openWindowsClipboardHistory() {
      const inp = document.getElementById("drawerCaptureInput");
      if (inp) inp.focus();
      const api = getApi();
      if (api && typeof api.open_windows_clipboard_history === "function") {
        const res = await api.open_windows_clipboard_history();
        if (res && res.ok) return;
      }
      await this.pasteFromWindowsClipboard();
    },

    async pasteFromWindowsClipboard() {
      const api = getApi();
      if (!api || !api.read_clipboard_smart) {
        return showToast("Yapıştırmak için Ctrl+V kullanabilirsin");
      }
      const res = await api.read_clipboard_smart();
      if (!res || !res.ok) return showToast((res && res.error) || "Pano boş");
      if (res.kind === "image" && res.imageDataUrl) {
        await this.savePayload({ imageDataUrl: res.imageDataUrl });
      } else if (res.text) {
        await this.savePayload({ text: res.text });
      }
    },

    saveImageFile(file) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          const title = file.name && !/^image\./i.test(file.name) ? file.name.replace(/\.[^.]+$/, "") : "";
          this.savePayload({ imageDataUrl: reader.result, title });
        }
      };
      reader.readAsDataURL(file);
    },

    async savePayload(payload) {
      try {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, "0");
        const enriched = {
          ...payload,
          createdDate: typeof DateUtils !== "undefined"
            ? DateUtils.toLocalDateStr(now)
            : `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
          createdTime: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
        };
        const res = await fetch("/api/drawer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(enriched),
        });
        const data = await res.json();
        if (!res.ok || !data.item) {
          return showToast(data.error || "Çekmeceye eklenemedi");
        }
        const saved = data.item;
        this.items.unshift(saved);
        this._sortItemsInPlace();
        this._loaded = true;
        this._syncGlobalSearch();
        if (this.activeTab !== "all" && this.activeTab !== saved.category) {
          this.setTab(saved.category);
        } else {
          this.renderItems();
        }
        showToast("Çekmeceye kaydedildi");

        if (saved.category === "link" && saved._autoTitlePending) {
          setTimeout(() => this.fetchItems(true), 3500);
        }
      } catch (_) {
        showToast("Kaydedilirken bağlantı hatası");
      }
    },

    _matchesSearch(item, qFolded) {
      if (!qFolded) return true;
      const dtInfo = this._resolveLocalDateTime(item);
      const hay = foldTr([
        item.title,
        item.content,
        item.note,
        item.url,
        item.platform,
        dtInfo.dateStr,
        dtInfo.timeStr,
      ].join(" "));
      return qFolded.split(/\s+/).filter(Boolean).every((tok) => hay.includes(tok));
    },

    _formatDateHeader(dateStr) {
      if (!dateStr) return "Tarihsiz";
      if (typeof DateUtils !== "undefined") {
        const today = DateUtils.toLocalDateStr();
        const yest = DateUtils.toLocalDateStr(DateUtils.addDays(new Date(), -1));
        if (dateStr === today) return `Bugün • ${DateUtils.formatFriendlyTurkish(dateStr)}`;
        if (dateStr === yest) return `Dün • ${DateUtils.formatFriendlyTurkish(dateStr)}`;
        return DateUtils.formatShortTurkish(dateStr) || dateStr;
      }
      return dateStr;
    },

    openLightbox(imgUrl, filename, title) {
      document.getElementById("drawerLightbox")?.remove();
      const box = document.createElement("div");
      box.id = "drawerLightbox";
      box.className = "drawer-lightbox";
      box.innerHTML = `
        <img src="${esc(imgUrl)}" alt="${esc(title)}" />
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn-primary" id="lbOpenWinBtn">Windows'ta Aç</button>
          <button type="button" class="btn-soft" id="lbCloseBtn">Kapat (Esc)</button>
        </div>
      `;
      box.addEventListener("click", (e) => {
        if (e.target === box) box.remove();
      });
      box.querySelector("#lbCloseBtn")?.addEventListener("click", () => box.remove());
      box.querySelector("#lbOpenWinBtn")?.addEventListener("click", () => {
        getApi()?.open_vault_image(filename);
      });
      document.body.appendChild(box);
    },

    renderItems() {
      const list = document.getElementById("drawerItemsList");
      if (!list) return;
      this._renderedOnce = true;

      const qFolded = foldTr(this.searchQuery);
      const counts = { all: 0, text: 0, link: 0, image: 0 };
      const filteredActive = [];

      this.items.forEach((it) => {
        if (!this._matchesSearch(it, qFolded)) return;
        counts.all += 1;
        if (it.category in counts) counts[it.category] += 1;
        if (this.activeTab === "all" || it.category === this.activeTab) {
          filteredActive.push(it);
        }
      });

      const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(val);
      };
      setTxt("drwTotalBadge", counts.all);
      setTxt("drwCountAll", counts.all);
      setTxt("drwCountText", counts.text);
      setTxt("drwCountLink", counts.link);
      setTxt("drwCountImage", counts.image);

      if (!filteredActive.length) {
        const msg = qFolded
          ? `"${esc(this.searchQuery)}" için eşleşme bulunamadı.`
          : "Çekmece boş. Yukarıya metin yazabilir, link ya da görsel ekleyebilirsin.";
        list.innerHTML = `<p class="placeholder-text" style="font-size:12.5px;text-align:center;margin-top:28px;">${msg}</p>`;
        return;
      }

      const byDate = new Map();
      filteredActive.forEach((it) => {
        const dtInfo = this._resolveLocalDateTime(it);
        const d = dtInfo.dateStr || "";
        if (!byDate.has(d)) byDate.set(d, []);
        byDate.get(d).push({ it, dtInfo });
      });

      const sortedDates = Array.from(byDate.keys()).sort((a, b) => b.localeCompare(a));
      const frag = document.createDocumentFragment();
      const catBadges = { text: "Metin", link: "Link", image: "Görsel" };

      sortedDates.forEach((dateStr) => {
        const groupEntries = byDate.get(dateStr) || [];
        const sec = document.createElement("section");
        sec.className = "drawer-date-group";
        sec.innerHTML = `<div class="drawer-date-heading"><span>${esc(this._formatDateHeader(dateStr))}</span><span>${groupEntries.length}</span></div>`;

        groupEntries.forEach(({ it, dtInfo }) => {
          const card = document.createElement("article");
          card.className = "drawer-item-card" + (this.editingId === it.id ? " is-editing" : "");
          card.dataset.drawerId = it.id;
          const imgUrl = it.imageFile ? `/api/vault/image/${encodeURIComponent(it.imageFile)}` : "";
          const badgeLabel = it.category === "link" && it.platform ? it.platform : (catBadges[it.category] || "Kayıt");
          const timeDisplay = dtInfo.timeStr || "";

          if (this.editingId === it.id) {
            const currentBody = it.category === "link" ? (it.note || "") : (it.content || "");
            card.innerHTML = `
              <div class="drawer-edit-form">
                <input type="text" data-ef="title" value="${esc(it.title || "")}" placeholder="Başlık" />
                <textarea data-ef="content" rows="4" placeholder="${it.category === "link" ? "Kısa not..." : "Metin içeriği..."}">${esc(currentBody)}</textarea>
                <div class="drawer-edit-footer">
                  <span class="drawer-edit-hint">Ctrl+Enter kaydet • Esc iptal</span>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn-soft" data-ef-cancel style="padding:5px 10px;font-size:11.5px;">İptal</button>
                    <button type="button" class="btn-primary" data-ef-save style="padding:5px 12px;font-size:11.5px;">Kaydet</button>
                  </div>
                </div>
              </div>
            `;

            const doSave = async () => {
              const title = card.querySelector('[data-ef="title"]')?.value.trim() || it.title;
              const bodyVal = card.querySelector('[data-ef="content"]')?.value ?? "";
              const patch = it.category === "link"
                ? { title, note: bodyVal.trim() }
                : { title, content: bodyVal.trim() };
              const res = await fetch(`/api/drawer/${encodeURIComponent(it.id)}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(patch),
              });
              if (res.ok) {
                const d = await res.json();
                const idx = this.items.findIndex((x) => x.id === it.id);
                if (idx >= 0 && d.item) this.items[idx] = d.item;
                this.editingId = "";
                this._syncGlobalSearch();
                this.renderItems();
                showToast("Güncellendi");
              }
            };

            card.querySelector("[data-ef-cancel]")?.addEventListener("click", () => {
              this.editingId = "";
              this.renderItems();
            });
            card.querySelector("[data-ef-save]")?.addEventListener("click", doSave);
            card.querySelectorAll("input, textarea").forEach((el) => {
              el.addEventListener("keydown", (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  doSave();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  this.editingId = "";
                  this.renderItems();
                }
              });
            });

            requestAnimationFrame(() => {
              const ta = card.querySelector('[data-ef="content"]');
              if (ta) {
                ta.focus();
                ta.selectionStart = ta.selectionEnd = ta.value.length;
              }
            });
          } else {
            const showBody = it.category === "text" && it.content && it.content.trim() !== (it.title || "").trim();
            card.innerHTML = `
              <div class="drawer-item-top">
                <div class="drawer-item-meta">
                  <span class="drawer-plat-badge is-${esc(it.category || "text")}">${esc(badgeLabel)}</span>
                  ${timeDisplay ? `<span class="drawer-time-lbl">${esc(timeDisplay)}</span>` : ""}
                </div>
                <div class="drawer-item-actions">
                  ${it.category === "link" ? `<button type="button" class="icon-action-btn" data-act="open" title="Tarayıcıda Aç">${SVG_EXTERNAL}</button>` : ""}
                  ${it.category === "image" ? `<button type="button" class="icon-action-btn" data-act="vision" title="Görsel AI'a Gönder">${SVG_SPARKLE}</button>` : ""}
                  ${(it.category === "text" || it.category === "link") && window.AuroraAi && window.AuroraAi.isActive() ? `<button type="button" class="icon-action-btn" data-act="ai-convert" title="AI ile Takvime / Notlara Aktar">${SVG_SPARKLE}</button>` : ""}
                  <button type="button" class="icon-action-btn" data-act="copy" title="Kopyala">${SVG_COPY}</button>
                  <button type="button" class="icon-action-btn" data-act="edit" title="Düzenle">${SVG_EDIT}</button>
                  <button type="button" class="icon-action-btn is-danger" data-act="delete" title="Sil">${SVG_CLOSE}</button>
                </div>
              </div>
              <div class="drawer-item-title">${esc(it.title || "Kayıt")}</div>
              ${it.category === "link" && it.url ? `<button type="button" class="drawer-link-url" data-act="open" title="${esc(it.url)}">${esc(it.url)}</button>` : ""}
              ${it.category === "image" && imgUrl ? `<img src="${esc(imgUrl)}" alt="${esc(it.title)}" class="drawer-img-thumb" loading="lazy" decoding="async" />` : ""}
              ${showBody ? `<div class="drawer-text-body">${esc(it.content)}</div>` : ""}
              ${it.note ? `<div class="drawer-item-note">${esc(it.note)}</div>` : ""}
            `;

            if (it.category === "text") {
              card.addEventListener("dblclick", (e) => {
                if (e.target.closest("button")) return;
                this.editingId = it.id;
                this.renderItems();
              });
            }

            card.querySelectorAll('[data-act="open"]').forEach((b) => {
              b.addEventListener("click", () => {
                if (it.url) getApi()?.open_external_url(it.url);
              });
            });

            card.querySelector(".drawer-img-thumb")?.addEventListener("click", () => {
              this.openLightbox(imgUrl, it.imageFile, it.title);
            });

            card.querySelector('[data-act="vision"]')?.addEventListener("click", async () => {
              if (!imgUrl) return;
              try {
                const r = await fetch(imgUrl);
                const blob = await r.blob();
                const fr = new FileReader();
                fr.onload = () => {
                  if (typeof fr.result === "string") {
                    this.close();
                    receiveCapturedScreen(fr.result);
                  }
                };
                fr.readAsDataURL(blob);
              } catch (_) {
                showToast("Görsel AI'a aktarılamadı");
              }
            });

            card.querySelector('[data-act="ai-convert"]')?.addEventListener("click", async (e) => {
              const btn = e.currentTarget;
              if (btn.disabled) return;
              btn.disabled = true;
              showToast("AI ile düzenlenip aktarılıyor...");
              try {
                const res = await fetch("/api/ai/polish", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    mode: "drawer_to_item",
                    title: it.title || "",
                    content: it.content || it.note || "",
                    url: it.url || "",
                  }),
                });
                const d = await res.json();
                if (!d || !d.ok || !d.item) {
                  showToast((d && d.error) || "Aktarılamadı");
                  return;
                }
                if (typeof DataStore !== "undefined") {
                  const created = DataStore.createItem({ ...d.item, source: "drawer-ai" });
                  showToast(created.date ? `Takvime eklendi: ${created.title}` : `Notlara eklendi: ${created.title}`);
                }
              } catch (_) {
                showToast("Aktarım sırasında bağlantı hatası");
              } finally {
                btn.disabled = false;
              }
            });

            card.querySelector('[data-act="copy"]')?.addEventListener("click", async () => {
              const copyVal = it.category === "link" ? it.url : (it.content || it.title);
              try {
                await navigator.clipboard.writeText(copyVal || "");
                showToast("Kopyalandı");
              } catch (_) {
                showToast("Kopyalanamadı");
              }
            });

            card.querySelector('[data-act="edit"]')?.addEventListener("click", () => {
              this.editingId = it.id;
              this.renderItems();
            });

            card.querySelector('[data-act="delete"]')?.addEventListener("click", async () => {
              const res = await fetch(`/api/drawer/${encodeURIComponent(it.id)}`, { method: "DELETE" });
              if (res.ok) {
                this.items = this.items.filter((x) => x.id !== it.id);
                this._syncGlobalSearch();
                this.renderItems();
                showToast("Silindi");
              }
            });
          }

          sec.appendChild(card);
        });

        frag.appendChild(sec);
      });

      list.innerHTML = "";
      list.appendChild(frag);
    },

    async loadScratchpad() {
      const api = getApi();
      if (!api || !api.get_scratchpad) return;
      const text = await api.get_scratchpad();
      const el = document.getElementById("drawerScratchInput");
      if (el && typeof text === "string") el.value = text;
    },

    renderPins() {
      const list = document.getElementById("drawerPinList");
      if (!list) return;
      const pins = Array.isArray(_status.pinnedFiles) ? _status.pinnedFiles : [];
      if (!pins.length) {
        list.innerHTML = `<span style="font-size:11px;color:var(--muted);">Sabitlenmiş dosya/klasör yok.</span>`;
        return;
      }
      list.innerHTML = "";
      pins.forEach((p) => {
        const row = document.createElement("div");
        row.className = "drawer-pin-row";
        row.innerHTML = `
          <button type="button" class="drawer-pin-open" title="${esc(p.path)}">
            <span class="ui-inline-row">${p.isDir ? SVG_FOLDER : SVG_FILE}</span>
            <span class="drawer-pin-name">${esc(p.name)}</span>
          </button>
          <button type="button" class="icon-action-btn is-danger" title="Kaldır">${SVG_CLOSE}</button>
        `;
        row.querySelector(".drawer-pin-open")?.addEventListener("click", async () => {
          const res = await getApi()?.open_local_path(p.path);
          if (res && !res.ok) showToast(res.error || "Açılamadı");
        });
        row.querySelector(".is-danger")?.addEventListener("click", async () => {
          const res = await getApi()?.remove_pinned_item(p.id);
          if (res && res.ok) {
            _status.pinnedFiles = res.pinnedFiles || [];
            this.renderPins();
          }
        });
        list.appendChild(row);
      });
    },

    focusItem(itemId) {
      if (!itemId) return this.open();
      this.searchQuery = "";
      const sEl = document.getElementById("drawerSearchInput");
      if (sEl) sEl.value = "";
      document.getElementById("drawerSearchClearBtn")?.classList.add("is-hidden");
      this.activeTab = "all";
      document.querySelectorAll("[data-drawer-tab]").forEach((b) => {
        b.classList.toggle("is-active", b.getAttribute("data-drawer-tab") === "all");
      });
      this.open({ skipInputFocus: true });
      this.renderItems();

      requestAnimationFrame(() => {
        const list = document.getElementById("drawerItemsList");
        const target = list?.querySelector(`[data-drawer-id="${CSS.escape(itemId)}"]`);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          target.classList.remove("is-search-highlight");
          void target.offsetWidth;
          target.classList.add("is-search-highlight");
          clearTimeout(this._highlightTimer);
          this._highlightTimer = setTimeout(() => target.classList.remove("is-search-highlight"), 2200);
        }
      });
    },

    toggle() {
      if (this.isOpen) this.close();
      else this.open();
    },

    open(opts = {}) {
      PluginManager.closeAll("drawer");
      this.isOpen = true;
      const drawerEl = document.getElementById("auroraWorkspaceDrawer");
      drawerEl?.classList.add("is-open");
      drawerEl?.setAttribute("aria-hidden", "false");
      document.getElementById("tbDrawerBtn")?.classList.add("is-active");
      if (!this._loaded) {
        this.fetchItems(true);
      } else if (!this._renderedOnce) {
        this.renderItems();
      }
      if (!opts.skipInputFocus) {
        setTimeout(() => {
          if (this.isOpen && !this.editingId) {
            document.getElementById("drawerCaptureInput")?.focus({ preventScroll: true });
          }
        }, 75);
      }
    },

    close() {
      this.isOpen = false;
      this.editingId = "";
      const drawerEl = document.getElementById("auroraWorkspaceDrawer");
      drawerEl?.classList.remove("is-open");
      drawerEl?.setAttribute("aria-hidden", "true");
      document.getElementById("tbDrawerBtn")?.classList.remove("is-active");
    },
  };

  /* Smart Clipboard Floating Banner */
  let _clipDismissTimer = null;

  function onSmartClipboard(text) {
    if (!text || !_status.clipboardWatch) return;
    let banner = document.getElementById("auroraClipBanner");
    if (banner) banner.remove();

    banner = document.createElement("div");
    banner.id = "auroraClipBanner";
    banner.className = "aurora-clip-banner";
    banner.innerHTML = `
      <span class="clip-banner-text"><strong>Panoda yakalandı:</strong> ${esc(text)}</span>
      <button type="button" class="btn-primary" id="clipAddPlanBtn" style="padding:5px 11px;font-size:12px;">Takvime Ekle</button>
      <button type="button" class="btn-soft" id="clipAddDrawerBtn" style="padding:5px 10px;font-size:12px;">Çekmeceye At</button>
      <button type="button" class="icon-action-btn" id="clipDismissBtn" aria-label="Kapat">${SVG_CLOSE}</button>
    `;
    document.body.appendChild(banner);

    const dismiss = () => {
      clearTimeout(_clipDismissTimer);
      banner.remove();
    };

    document.getElementById("clipDismissBtn")?.addEventListener("click", dismiss);
    document.getElementById("clipAddDrawerBtn")?.addEventListener("click", () => {
      dismiss();
      WorkspaceDrawer.savePayload({ text });
    });
    document.getElementById("clipAddPlanBtn")?.addEventListener("click", () => {
      dismiss();
      if (typeof DateTimeParser !== "undefined" && typeof DataStore !== "undefined") {
        const d = DateTimeParser.extract(text);
        const targetDate = d.date || DateUtils.toLocalDateStr();
        const title = (d.cleanText || text).slice(0, 72);
        DataStore.createItem({
          type: d.time ? "event" : "note",
          title,
          content: text,
          date: targetDate,
          time: d.time || "",
          tags: ["plan"],
          priority: 1,
          source: "clipboard",
        });
        showToast(`Panodan eklendi: ${DateUtils.formatFriendlyTurkish(targetDate)}${d.time ? " • " + d.time : ""}`);
      }
    });

    clearTimeout(_clipDismissTimer);
    _clipDismissTimer = setTimeout(dismiss, 14000);
  }

  /* Native Export Interceptor & Desktop Settings Card */
  function interceptNativeExports() {
    document.addEventListener(
      "click",
      async (e) => {
        const jsonBtn = e.target.closest("#exportJsonBtn");
        const icsBtn = e.target.closest("#exportIcsBtn");
        if (!jsonBtn && !icsBtn) return;
        const api = getApi();
        if (!api || !api.export_file) return;

        e.preventDefault();
        e.stopImmediatePropagation();
        const kind = icsBtn ? "ics" : "json";
        const res = await api.export_file(kind);
        if (res && res.ok) showToast(`Kaydedildi: ${res.filename}`);
        else if (res && !res.cancelled) showToast("Kaydetme hatası: " + (res.error || "Bilinmeyen hata"));
      },
      true
    );
  }

  function mountDesktopSettingsCard() {
    const stack = document.querySelector("#view-settings .settings-stack");
    if (!stack || document.getElementById("desktopSettingsCard")) return;

    const card = document.createElement("div");
    card.id = "desktopSettingsCard";
    card.className = "settings-card";
    card.innerHTML = `
      <div class="settings-row-header">
        <span class="settings-label">Masaüstü Uygulaması & AuroraKasa (Obsidian Uyumlu)</span>
        <span class="settings-hint">Windows sistem ayarları, otomatik bellek yönetimi ve yerel Markdown kasa kontrolü.</span>
      </div>

      <div class="desktop-vault-path" id="desktopVaultPathText">Kasa Klasörü: AuroraKasa/ (Etkinlikler, Notlar, Çekmece, Karalama.md)</div>

      <div class="desktop-toggle-list">
        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Windows ile Otomatik Başlat</strong>
            <small>Bilgisayar açıldığında Aurora otomatik başlar ve hatırlatmalar hazır olur.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefAutoStart" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Kapatınca Sistem Tepsisine Küçült</strong>
            <small>✕ butonuna basınca uygulama arka planda sessizce bekler ve belleği otomatik optimize eder.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefTray" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Arka Planda Uyku Modu (Düşük CPU)</strong>
            <small>Başka uygulamaya geçtiğinde tüm animasyonlar duraklatılır; geri dönünce anında devam eder.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefEcoSleep" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Kopyalanan Tarih ve Linkleri Yakala</strong>
            <small>Ctrl+C ile kopyaladığın metinlerde tarih, saat veya toplantı linki fark edince tek tıkla ekleme şeridi açar (Windows Pano ayarından bağımsızdır).</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefClip" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Masaüstü Bildirimleri</strong>
            <small>Yaklaşan etkinliklerden 15 dakika önce ve tam saatinde sesli Windows bildirimi gönderir.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefNotify" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Her Zaman Üstte Tut</strong>
            <small>Diğer pencerelerin (VS Code, tarayıcı, PDF) üzerinde sabit kalır.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefPin" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Otomatik Günlük Yedekleme</strong>
            <small>Son 7 günün yedeklerini AuroraKasa/Yedekler klasöründe otomatik saklar.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefBackup" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Açılışta Otomatik Güncelleme Kontrolü</strong>
            <small>Açık olduğunda her başlatmada yeni sürüm taranır ve güncelleme varsa önüne pencere çıkar.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefAutoUpdate" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <div class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Görsel Efekt Profili</strong>
            <small>Dengeli: yalnızca uygulama açıkken çalışır • Tasarruf: düşük CPU • Tam: arka planda da çalışır.</small>
          </span>
          <select id="desktopPerfModeSelect" class="field-input" style="width:168px;padding:6px 28px 6px 10px;font-size:12.5px;">
            <option value="auto">Dengeli (Önerilen)</option>
            <option value="lite">Tasarruf (Düşük CPU)</option>
            <option value="full">Tam Efekt</option>
          </select>
        </div>
      </div>

      <div class="backup-actions-row">
        <button type="button" class="btn-soft" id="desktopOpenVaultBtn">${SVG_FOLDER}<span>AuroraKasa'yı Aç</span></button>
        <button type="button" class="btn-soft" id="desktopSyncVaultBtn">${SVG_REFRESH}<span>Kasayı Eşitle (.md)</span></button>
        <button type="button" class="btn-soft" id="desktopBackupNowBtn">Şimdi Yedekle</button>
        <button type="button" class="btn-soft" id="desktopTestNotifyBtn">Bildirimi Test Et</button>
      </div>


      <div class="desktop-hotkeys-strip">
        <div class="desktop-hk-pill"><kbd>Ctrl + Alt + A</kbd><span>Aurora Göster / Gizle</span></div>
        <div class="desktop-hk-pill"><kbd>Ctrl + Alt + N</kbd><span>Anında Hızlı Plan</span></div>
        <div class="desktop-hk-pill"><kbd>Ctrl + Alt + D</kbd><span>Çekmeceyi Aç</span></div>
        <div class="desktop-hk-pill"><kbd>Ctrl + Alt + S</kbd><span>Ekran Tara → Görsel AI</span></div>
      </div>

      <div class="desktop-danger-row">
        <div class="desktop-toggle-info">
          <strong class="desktop-danger-title">Uygulamadan Çık</strong>
          <small>Arka planda da çalışmaz, tamamen kapatılır.</small>
        </div>
        <button type="button" class="btn-danger-solid" id="desktopQuitAppBtn">Uygulamadan Çık</button>
      </div>
    `;

    const seasonInfo = stack.querySelector(".settings-season-info");
    if (seasonInfo) stack.insertBefore(card, seasonInfo);
    else stack.appendChild(card);

    const bindPref = (elId, key, labelOn, labelOff) => {
      document.getElementById(elId)?.addEventListener("change", async (e) => {
        const api = getApi();
        if (!api) return;
        const want = Boolean(e.target.checked);
        const res = await api.set_desktop_pref(key, want);
        if (res && typeof res.value === "boolean") {
          e.target.checked = res.value;
          _status[key] = res.value;
          if (key === "alwaysOnTop") syncPinState(res.value);
          updateStatusBar();
          showToast(res.value ? labelOn : labelOff);
        }
      });
    };

    bindPref("desktopPrefAutoStart", "autoStart", "Windows ile başlatma açıldı", "Windows ile başlatma kapatıldı");
    bindPref("desktopPrefTray", "closeToTray", "Sistem tepsisine küçültme açıldı", "Kapatınca tamamen çıkılacak");
    bindPref("desktopPrefEcoSleep", "ecoSleepOnBlur", "Arka plan uyku modu açıldı", "Arka plan uyku modu kapatıldı");
    bindPref("desktopPrefClip", "clipboardWatch", "Akıllı pano takibi açıldı", "Akıllı pano takibi kapatıldı");
    bindPref("desktopPrefNotify", "notifyEnabled", "Masaüstü bildirimleri açıldı", "Masaüstü bildirimleri kapatıldı");
    bindPref("desktopPrefPin", "alwaysOnTop", "Pencere üstte sabitlendi", "Üstte tutma kapatıldı");
    bindPref("desktopPrefBackup", "autoBackup", "Otomatik günlük yedekleme açıldı", "Otomatik günlük yedekleme kapatıldı");
    bindPref("desktopPrefAutoUpdate", "autoUpdateCheck", "Açılışta otomatik güncelleme kontrolü açıldı", "Açılışta otomatik güncelleme kontrolü kapatıldı");

    document.getElementById("desktopPerfModeSelect")?.addEventListener("change", (e) => {
      applyPerfMode(e.target.value);
      showToast("Performans profili güncellendi");
    });

    document.getElementById("desktopOpenVaultBtn")?.addEventListener("click", () => {
      getApi()?.open_vault_folder();
    });

    document.getElementById("desktopSyncVaultBtn")?.addEventListener("click", async () => {
      const res = await getApi()?.sync_vault_now();
      if (res && res.ok) {
        if (typeof DataStore !== "undefined") await DataStore.syncFromServer();
        await WorkspaceDrawer.fetchItems();
        showToast(`Kasa eşitlendi: ${res.exported} dışa, ${res.imported} yeni, ${res.updatedFromVault} güncel`);
      } else {
        showToast((res && res.error) || "Kasa eşitlenemedi");
      }
    });

    document.getElementById("desktopBackupNowBtn")?.addEventListener("click", async () => {
      const res = await getApi()?.backup_now();
      if (res && res.ok) showToast(`Yedek oluşturuldu: ${res.filename}`);
      else showToast((res && res.error) || "Yedek oluşturulamadı");
    });

    document.getElementById("desktopTestNotifyBtn")?.addEventListener("click", () => {
      getApi()?.send_notification("Aurora Bildirim Testi", "Masaüstü bildirimleri sorunsuz çalışıyor.");
    });

    document.getElementById("desktopQuitAppBtn")?.addEventListener("click", () => {
      getApi()?.quit_app();
    });

  }

  function applyStatusToUi(st) {
    if (!st || typeof st !== "object") return;
    _status = { ..._status, ...st };
    syncPinState(_status.alwaysOnTop);
    syncMiniState(_status.miniMode);
    syncMaxState(_status.isMaximized);

    const setCheck = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.checked = Boolean(val);
    };
    setCheck("desktopPrefAutoStart", _status.autoStart);
    setCheck("desktopPrefTray", _status.closeToTray);
    setCheck("desktopPrefEcoSleep", _status.ecoSleepOnBlur);
    setCheck("desktopPrefClip", _status.clipboardWatch);
    setCheck("desktopPrefNotify", _status.notifyEnabled);
    setCheck("desktopPrefPin", _status.alwaysOnTop);
    setCheck("desktopPrefBackup", _status.autoBackup);
    setCheck("desktopPrefAutoUpdate", _status.autoUpdateCheck);

    const vaultText = document.getElementById("desktopVaultPathText");
    if (vaultText && _status.vaultDir) {
      vaultText.textContent = `Obsidian Kasa Klasörü: ${_status.vaultDir}`;
    }

    const formattedVer = _status.version ? `v${String(_status.version).replace(/^v/i, "")}` : "";
    const tbVer = document.getElementById("tbAppVersion");
    if (tbVer && formattedVer) tbVer.textContent = formattedVer;

    const slider = document.getElementById("tbOpacitySlider");
    const valEl = document.getElementById("tbOpacityVal");
    const op = Number(_status.opacity) || 100;
    if (slider) slider.value = String(op);
    if (valEl) valEl.textContent = `%${op}`;
    document.getElementById("tbOpacityBtn")?.classList.toggle("is-active", op < 100);

    if (_status.upToDateOnBoot) {
      _deferredUpdateInfo = null;
      _updateUpToDate = true;
      window.__auroraAutoUpdateChecked = true;
      syncDeferredUpdateButton();
    }
    WorkspaceDrawer.renderPins();
    FocusStudio.render();
    updateStatusBar();
  }

  /* DWM Theme Sync, Global Shortcuts & Sleep Listeners */
  function observeThemeForDwm() {
    const sync = () => {
      const theme = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
      getApi()?.set_titlebar_theme(theme);
    };
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    sync();
  }

  function bindDesktopShortcuts() {
    document.addEventListener("keydown", (e) => {
      const t = e.target;
      const isEditable = Boolean(
        t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)
      );
      if (isEditable && (e.ctrlKey || e.metaKey) && !e.altKey) {
        const k = (e.key || "").toLowerCase();
        if (k === "z" || k === "y" || k === "x" || k === "c" || k === "v" || k === "a") {
          return;
        }
      }

      const lb = document.getElementById("drawerLightbox");
      if (e.key === "Escape" && lb) {
        e.preventDefault();
        lb.remove();
        return;
      }

      if (e.key === "Escape" && FocusStudio.zenOpen) {
        e.preventDefault();
        FocusStudio.closeZen();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "d") {
        e.preventDefault();
        WorkspaceDrawer.toggle();
        return;
      }

      if (WorkspaceDrawer.isOpen) {
        if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) {
          if (e.key === "1") { e.preventDefault(); WorkspaceDrawer.setTab("text"); return; }
          if (e.key === "2") { e.preventDefault(); WorkspaceDrawer.setTab("link"); return; }
          if (e.key === "3") { e.preventDefault(); WorkspaceDrawer.setTab("image"); return; }
          if (e.key.toLowerCase() === "f") {
            e.preventDefault();
            const s = document.getElementById("drawerSearchInput");
            s?.focus();
            s?.select();
            return;
          }
        }
        if (e.key === "Escape") {
          if (WorkspaceDrawer.searchQuery) {
            WorkspaceDrawer.searchQuery = "";
            const s = document.getElementById("drawerSearchInput");
            if (s) s.value = "";
            document.getElementById("drawerSearchClearBtn")?.classList.add("is-hidden");
            WorkspaceDrawer.renderItems();
          } else {
            WorkspaceDrawer.close();
          }
          e.preventDefault();
          return;
        }
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          ViewHistory.back();
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          ViewHistory.forward();
        }
      }
    });

    window.addEventListener("blur", () => {
      const mode = getPerfModePref();
      if (mode === "full") return;
      if (mode === "auto" || _status.ecoSleepOnBlur) setSleepState(true);
    });
    window.addEventListener("focus", () => {
      setSleepState(false);
      clearStuckNavTitles();
    });
    document.addEventListener("visibilitychange", () => {
      if (getPerfModePref() === "full") setSleepState(false);
      else setSleepState(document.hidden);
    });
  }

  function onGlobalQuickCapture() {
    setSleepState(false);
    if (typeof Router !== "undefined") Router.navigate("home");
    requestAnimationFrame(() => {
      const input = document.getElementById("quickPlanInput");
      if (input) {
        input.focus();
        input.select();
      }
    });
  }

  function onGlobalOpenDrawer() {
    setSleepState(false);
    WorkspaceDrawer.open();
  }

  function receiveCapturedScreen(dataUrl) {
    if (!dataUrl) return;
    setSleepState(false);
    if (window.AuroraAiHub && typeof window.AuroraAiHub.receiveScreenshot === "function") {
      window.AuroraAiHub.receiveScreenshot(dataUrl);
      return;
    }
    if (typeof VisionView === "undefined") return;
    if (typeof Router !== "undefined") Router.navigate("vision");
    if (Array.isArray(VisionView.queuedImages) && VisionView.queuedImages.length > 0) {
      if (VisionView.queuedImages.length >= (VisionView.MAX_IMAGES || 5)) {
        showToast(`En fazla ${VisionView.MAX_IMAGES || 5} görsel eklenebilir`);
      } else {
        VisionView.queuedImages.push({
          id: `vcap_${Date.now()}`,
          name: `Ekran Taraması ${VisionView.queuedImages.length + 1}`,
          dataUrl,
        });
        VisionView.renderQueue();
        showToast(`Ekran görüntüsü eklendi (${VisionView.queuedImages.length}/${VisionView.MAX_IMAGES || 5})`);
      }
      return;
    }
    VisionView.currentImageDataUrl = dataUrl;
    VisionView.currentImages = [dataUrl];
    VisionView.currentHint = document.getElementById("visionHintInput")?.value.trim() || "";
    VisionView.analyzeImage();
  }

  function openDrawerItem(itemId) {
    setSleepState(false);
    WorkspaceDrawer.focusItem(itemId);
  }

  window.AuroraDesktop = {
    onGlobalQuickCapture,
    onGlobalOpenDrawer,
    openDrawerItem,
    receiveCapturedScreen,
    showUpdatePopup: (info) => showStartupUpdatePopup(info),
    setUpToDate,
    onSmartClipboard,
    syncPinState,
    syncMiniState,
    syncMaxState,
    showSnapHint,
    setSleepState,
  };

  function clearStuckNavTitles() {
    document.querySelectorAll(".sidebar .nav-item").forEach((el) => {
      const t = el.getAttribute("title");
      if (t) {
        if (!el.dataset.auroraTip) el.dataset.auroraTip = t;
        el.removeAttribute("title");
      }
    });
  }

  function guardNativeTooltips() {
    clearStuckNavTitles();
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar || sidebar.dataset.tipGuarded === "1") return;
    sidebar.dataset.tipGuarded = "1";

    const hideAll = () => clearStuckNavTitles();
    window.addEventListener("blur", hideAll);
    sidebar.addEventListener("pointerdown", hideAll, true);
    sidebar.addEventListener("click", hideAll, true);

    sidebar.addEventListener(
      "pointerenter",
      (e) => {
        const item = e.target.closest && e.target.closest(".nav-item");
        if (!item) return;
        const t = item.getAttribute("title");
        if (t && !item.dataset.auroraTip) {
          item.dataset.auroraTip = t;
        }
        if (!_pointerMovedAfterReveal) {
          item.removeAttribute("title");
          return;
        }
        if (item.dataset.auroraTip) {
          item.setAttribute("title", item.dataset.auroraTip);
        }
      },
      true
    );

    sidebar.addEventListener(
      "pointerleave",
      (e) => {
        const item = e.target.closest && e.target.closest(".nav-item");
        if (item) item.removeAttribute("title");
      },
      true
    );
  }

  function revealWindowPainted() {
    clearStuckNavTitles();
    _pointerMovedAfterReveal = false;
    requestAnimationFrame(() => {
      document.documentElement.classList.remove("aurora-booting");
      clearStuckNavTitles();
      if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
      }
      requestAnimationFrame(() => {
        const api = getApi();
        if (api && typeof api.notify_app_ready === "function") {
          api.notify_app_ready();
        }
        setTimeout(() => {
          const onFirstRealMove = () => {
            _pointerMovedAfterReveal = true;
            window.removeEventListener("pointermove", onFirstRealMove, true);
          };
          window.addEventListener("pointermove", onFirstRealMove, { capture: true, passive: true });
        }, 420);
      });
    });
  }

  function showStartupUpdatePopup(info) {
    if (_isUpdating || !info || !info.ok || !info.hasUpdate || !info.downloadUrl) return;
    document.getElementById("auroraUpdateModalBackdrop")?.remove();

    const pubDateTr = formatUpdateDateTr(info);
    const cleanedNotes = cleanUpdateNotes(info.notes);
    const sizeBadge = info.assetSizeMb ? ` • ${info.assetSizeMb} MB` : "";

    const backdrop = document.createElement("div");
    backdrop.id = "auroraUpdateModalBackdrop";
    backdrop.className = "aurora-update-modal-backdrop";
    backdrop.innerHTML = `
      <div class="aurora-update-modal" role="dialog" aria-modal="true" aria-label="Yeni Güncelleme Mevcut">
        <div class="upd-modal-head">
          <div class="upd-modal-title-wrap">
            <span class="upd-modal-pill">Yeni Sürüm</span>
            <h3>Aurora v${esc(info.latestVersion)} Hazır</h3>
          </div>
          <button type="button" class="icon-action-btn" id="updModalCloseBtn" aria-label="Kapat">${SVG_CLOSE}</button>
        </div>
        <p class="upd-modal-meta">Mevcut sürüm: v${esc(info.currentVersion)}${pubDateTr ? " • " + esc(pubDateTr) : ""}${sizeBadge}</p>
        ${cleanedNotes ? `<div class="desktop-update-notes">${esc(cleanedNotes)}</div>` : `<p class="upd-modal-desc">Yeni iyileştirmeler ve hata düzeltmeleri güvenle indirilecek.</p>`}
        <div class="upd-modal-actions">
          <button type="button" class="btn-soft" id="updModalLaterBtn">Daha Sonra</button>
          <button type="button" class="btn-soft" id="updModalGithubBtn">GitHub'da Gör</button>
          <button type="button" class="btn-primary" id="updModalInstallBtn">${SVG_DOWNLOAD}<span>İndir ve Güncelle</span></button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    setDeferredUpdateBadge(info);

    const closeModal = () => {
      document.removeEventListener("keydown", onEsc);
      backdrop.remove();
      if (!_isUpdating) setDeferredUpdateBadge(info);
    };
    const onEsc = (e) => {
      if (e.key === "Escape") closeModal();
    };
    document.addEventListener("keydown", onEsc);

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.getElementById("updModalCloseBtn")?.addEventListener("click", closeModal);
    document.getElementById("updModalLaterBtn")?.addEventListener("click", closeModal);
    document.getElementById("updModalGithubBtn")?.addEventListener("click", () => {
      if (info.htmlUrl) getApi()?.open_external_url(info.htmlUrl);
    });

    const installBtn = document.getElementById("updModalInstallBtn");
    installBtn?.addEventListener("click", () => {
      document.removeEventListener("keydown", onEsc);
      startDirectUpdate(info);
    });
  }

  function scheduleStartupUpdateCheck() {
    if (window.__auroraAutoUpdateChecked) return;
    window.__auroraAutoUpdateChecked = true;
    // Run startup update check only when opted in via Desktop Settings
    if (!_status.autoUpdateCheck) return;
    setTimeout(async () => {
      if (!_status.autoUpdateCheck || _isUpdating || _updateUpToDate) return;
      const api = getApi();
      if (!api || typeof api.check_for_updates !== "function") return;
      try {
        const info = await api.check_for_updates("");
        if (!_isUpdating && info && info.ok && info.hasUpdate && info.downloadUrl) {
          showStartupUpdatePopup(info);
        }
      } catch (_) {}
    }, 2200);
  }

  async function syncInitialStatus() {
    const api = getApi();
    if (!api || _apiReady) return;
    _apiReady = true;
    try {
      const st = await api.get_desktop_status();
      applyStatusToUi(st);
      observeThemeForDwm();
    } catch (_) {
    } finally {
      revealWindowPainted();
      scheduleStartupUpdateCheck();
    }
  }

  function safeStep(name, fn) {
    try {
      fn();
    } catch (err) {
      console.error(`[AuroraDesktop] ${name} error:`, err);
    }
  }

  function init() {
    if (window.__auroraDesktopInitialized) return;
    window.__auroraDesktopInitialized = true;

    if (typeof DataStore !== "undefined" && !DataStore.state && typeof DataStore.init === "function") {
      safeStep("DataStoreEnsure", () => DataStore.init());
    }

    safeStep("Titlebar", mountTitlebar);
    safeStep("ResizeHandles", mountResizeHandles);
    safeStep("OpacityPopover", mountOpacityPopover);
    safeStep("StatusBar", mountStatusBar);
    safeStep("FocusStudio", () => FocusStudio.mount());
    safeStep("WorkspaceDrawer", () => WorkspaceDrawer.mount());
    safeStep("NativeExports", interceptNativeExports);
    safeStep("SettingsCard", mountDesktopSettingsCard);
    safeStep("Shortcuts", bindDesktopShortcuts);
    safeStep("ViewHistory", () => ViewHistory.hookRouter());
    safeStep("NextEventPill", updateNextEventPill);
    safeStep("StatusUpdate", updateStatusBar);
    safeStep("TooltipGuard", guardNativeTooltips);
    safeStep("HoverShortcuts", () => {
      const qp = document.getElementById("quickPlanInput");
      if (qp && !qp.title) qp.title = "Hızlı Plan Ekle (Ctrl+Alt+N)";
    });

    // Dismiss open overlays on sidebar interaction
    document.querySelector(".sidebar")?.addEventListener(
      "click",
      () => {
        PluginManager.closeAll();
      },
      true
    );

    // Close other overlays when mascot chat opens, and dismiss mascot chat on outside click / Escape
    document.addEventListener(
      "click",
      (e) => {
        if (e.target.closest("#auroraMascotBtn")) {
          const panel = document.getElementById("auroraChatPanel");
          if (panel && panel.classList.contains("is-hidden")) {
            PluginManager.closeAll("chat");
          }
        }
      },
      true
    );

    document.addEventListener("mousedown", (e) => {
      const chatPanel = document.getElementById("auroraChatPanel");
      if (!chatPanel || chatPanel.classList.contains("is-hidden")) return;
      const target = e.target;
      if (
        chatPanel.contains(target) ||
        target.closest("#auroraMascotBtn") ||
        target.closest(".aurora-mascot-wrap") ||
        target.closest("#toast") ||
        target.closest("#auroraUpdateModalBackdrop")
      ) {
        return;
      }
      const closeBtn = document.getElementById("auroraChatCloseBtn");
      if (closeBtn) closeBtn.click();
      else chatPanel.classList.add("is-hidden");
    });

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      const chatPanel = document.getElementById("auroraChatPanel");
      if (!chatPanel || chatPanel.classList.contains("is-hidden")) return;
      const closeBtn = document.getElementById("auroraChatCloseBtn");
      if (closeBtn) closeBtn.click();
      else chatPanel.classList.add("is-hidden");
    });

    // Dismiss open overlays before opening Command Palette
    if (typeof CommandPalette !== "undefined" && !CommandPalette.__desktopHooked) {
      CommandPalette.__desktopHooked = true;
      const origCmdOpen = CommandPalette.open.bind(CommandPalette);
      CommandPalette.open = () => {
        PluginManager.closeAll("cmd");
        origCmdOpen();
      };
    }

    // Fallback reveal guard for dev/browser sessions without PyWebView
    setTimeout(() => {
      document.documentElement.classList.remove("aurora-booting");
    }, 300);

    if (typeof DataStore !== "undefined" && typeof DataStore.subscribe === "function") {
      DataStore.subscribe((_, type) => {
        if (type === "items") {
          updateNextEventPill();
          updateStatusBar();
          if (FocusStudio.isOpen) FocusStudio.refreshTaskOptions();
        }
      });
    }

    setInterval(() => {
      if (_isSleeping || document.hidden) return;
      updateNextEventPill();
    }, 30000);

    if (getApi()) {
      syncInitialStatus();
    } else {
      window.addEventListener("pywebviewready", syncInitialStatus, { once: true });
    }
  }

  if (document.readyState === "complete") {
    init();
  } else {
    document.addEventListener("DOMContentLoaded", () => setTimeout(init, 0), { once: true });
  }
})();
