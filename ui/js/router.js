const ThemeManager = {
  _mediaBound: false,

  resolve(theme) {
    if (theme === "system") {
      return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
    return theme === "dark" ? "dark" : "light";
  },

  ensureSystemOption() {
    const container = $("themeSelector");
    if (!container || container.querySelector('[data-theme-choice="system"]')) return;
    const sibling = container.querySelector(".theme-option");
    let btn;
    if (sibling) {
      btn = sibling.cloneNode(true);
      btn.classList.remove("is-selected");
      btn.dataset.themeChoice = "system";
      btn.setAttribute("aria-checked", "false");
      const previewEl = btn.querySelector("[class*='preview'], [class*='swatch']");
      if (previewEl) {
        previewEl.className = previewEl.className
          .replace(/theme-preview-\S+/g, "")
          .replace(/is-light|is-dark/g, "")
          .trim() + " theme-preview-system";
        previewEl.innerHTML = "";
      }
      const titleEl = btn.querySelector("strong, .theme-name, .theme-title");
      const subEl = btn.querySelector("small, .theme-desc, .theme-sub");
      if (titleEl) {
        titleEl.textContent = "Sistem";
        if (subEl && subEl !== titleEl) subEl.textContent = "Cihaz temasına otomatik uyar";
      } else {
        const textNodes = Array.from(btn.querySelectorAll("span")).filter((el) => el !== previewEl);
        if (textNodes[0]) textNodes[0].textContent = "Sistem";
        if (textNodes[1]) textNodes[1].textContent = "Cihaz temasına otomatik uyar";
      }
    } else {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "theme-option";
      btn.dataset.themeChoice = "system";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", "false");
      btn.innerHTML = `
        <span class="theme-preview theme-preview-system" aria-hidden="true"></span>
        <span class="theme-option-text"><strong>Sistem</strong><small>Cihaz temasına otomatik uyar</small></span>
      `;
    }
    container.appendChild(btn);
  },

  initSystemListener() {
    if (this._mediaBound || !window.matchMedia) return;
    this._mediaBound = true;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (DataStore.getUserSettings().theme === "system") {
        this.apply("system");
      }
    };
    if (typeof mq.addEventListener === "function") mq.addEventListener("change", onChange);
    else if (typeof mq.addListener === "function") mq.addListener(onChange);
  },

  apply(theme) {
    const raw =
      theme !== undefined && theme !== null
        ? theme
        : (typeof DataStore !== "undefined" ? DataStore.getUserSettings?.()?.theme : undefined) ??
          (typeof window !== "undefined" && window.AuroraWebTheme ? window.AuroraWebTheme.choice : undefined);
    const choice = raw === "dark" || raw === "system" ? raw : "light";
    const effective = this.resolve(choice);
    const root = document.documentElement;
    root.dataset.themeChoice = choice;
    root.style.colorScheme = effective;
    if (effective === "dark") document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    document.querySelectorAll("#themeSelector .theme-option").forEach((btn) => {
      const sel = btn.dataset.themeChoice === choice;
      btn.classList.toggle("is-selected", sel);
      btn.setAttribute("aria-checked", String(sel));
    });
  },

  set(theme) {
    if (theme !== "light" && theme !== "dark" && theme !== "system") return;
    DataStore.updateUserSettings({ theme });
    this.apply(theme);
  },

  toggle() {
    const effective = this.resolve(DataStore.getUserSettings().theme);
    this.set(effective === "dark" ? "light" : "dark");
  },
};

const PerfManager = {
  isLite: false,
  isSwitchingView: false,
  _switchTimer: null,

  forceLite: false,

  detectLite() {
    if (this.forceLite) return true;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return true;
    }
    if (typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 2) {
      return true;
    }
    if (typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 2) {
      return true;
    }

    // Detect software WebGL renderers to enable lite performance mode
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl", { failIfMajorPerformanceCaveat: false })
        || c.getContext("experimental-webgl");
      if (!gl) return true;
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      let renderer = "";
      if (dbg) {
        renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "");
      }
      const loseExt = gl.getExtension("WEBGL_lose_context");
      if (loseExt) loseExt.loseContext();
      if (/swiftshader|llvmpipe|software|microsoft basic render|mesa offscreen|subzero/i.test(renderer)) {
        return true;
      }
    } catch (_) {
      return true;
    }
    return false;
  },

  init() {
    try {
      const pref = localStorage.getItem("auroraPerfMode");
      this.forceLite = pref === "lite";
      if (pref === "full") localStorage.removeItem("auroraPerfMode");
    } catch (_) {}
    this.isLite = this.detectLite();
    document.documentElement.classList.toggle("perf-lite", this.isLite);
    window.AuroraPerf = this;
  },

  setForcedLite(enabled) {
    this.forceLite = Boolean(enabled);
    try {
      if (this.forceLite) localStorage.setItem("auroraPerfMode","lite");
      else localStorage.removeItem("auroraPerfMode");
    } catch (_) {}
    const lite = this.detectLite();
    if (this.isLite === lite) return;
    this.isLite = lite;
    document.documentElement.classList.toggle("perf-lite", lite);
    window.dispatchEvent(new CustomEvent("aurora:perfchange", { detail: { isLite: lite } }));
  },

  beginViewSwitch(durationMs = 160) {
    this.isSwitchingView = true;
    document.documentElement.classList.add("is-switching-view");
    clearTimeout(this._switchTimer);
    this._switchTimer = setTimeout(() => {
      this.isSwitchingView = false;
      document.documentElement.classList.remove("is-switching-view");
    }, durationMs);
  },
};

// Animate the foreground only. Applying opacity to a glass ancestor changes
// the backdrop sampled by every panel below it, especially in WKWebView.
const AuroraMotion = (() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const running = new Map();
  function cancel(owner) {
    const group = running.get(owner);
    if (!group) return;
    running.delete(owner);
    group.animations.forEach(a => a.cancel());
  }
  function play(owner, targets, entering, finish, distance = 6) {
    const from=new Map();
    for(const animation of running.get(owner)?.animations||[]){
      const target=animation.effect?.target;
      if(!target||!targets.includes(target))continue;
      const current=getComputedStyle(target);
      from.set(target,{opacity:current.opacity,transform:current.transform});
    }
    cancel(owner);
    if (document.hidden || reduced.matches || !Element.prototype.animate || !targets.length) {
      finish?.();
      return;
    }
    const duration = PerfManager.isLite ? 95 : entering ? 175 : 135;
    const resting = {transform:"translateY(0)",opacity:1};
    const edge = {transform:"translateY(-" + distance + "px)",opacity:0};
    const animations = targets.map(el=>el.animate([from.get(el) || (entering ? edge : resting), entering ? resting : edge], {
      duration, easing: entering ? "cubic-bezier(.2,.8,.24,1)" : "cubic-bezier(.4,0,.65,1)", fill:"both"
    }));
    const group = {animations,finish};
    running.set(owner,group);
    // External cancellation (e.g. hiding the containing view) must settle the
    // UI. A newer request for this owner has already replaced the group.
    const complete = () => {
      if (running.get(owner) !== group) return;
      cancel(owner);
      finish?.();
    };
    Promise.all(animations.map(a=>a.finished)).then(complete,complete);
  }
  function settle() {
    for (const [owner,group] of running) {
      cancel(owner);
      group.finish?.();
    }
  }
  document.addEventListener("visibilitychange",()=>{if(document.hidden) settle();});
  reduced.addEventListener("change",()=>{if(reduced.matches) settle();});
  return {play,cancel};
})();

const ViewScheduler = {
  dirty: { home: true, calendar: true, notes: true, holidays: false, "aurora-ai": true, "ai-profile": true, settings: true },
  _rafId: null,

  markDirty(...views) {
    views.forEach((v) => {
      if (v in this.dirty) this.dirty[v] = true;
    });
    const active = Router.currentView;
    if (active && this.dirty[active]) {
      this._scheduleFlush(active);
    }
  },

  _scheduleFlush(view) {
    if (this._rafId) return;
    this._rafId = requestAnimationFrame(() => {
      this._rafId = null;
      this.flush(Router.currentView || view);
    });
  },

  flush(view) {
    if (view !== Router.currentView || !this.dirty[view]) return;
    this.dirty[view] = false;
    if (view === "home") {
      HomeView.renderRoleBadge();
      HomeView.renderTodayPlans();
      HolidayEngine.renderAll();
      ClockManager.render(true);
    } else if (view === "calendar") {
      CalendarView.render();
    } else if (view === "notes") {
      NotesView.render();
    } else if (view === "settings") {
      SettingsView.syncRole(true);
    } else if (view === "holidays") {
      if (typeof HolidayEngine !== "undefined" && typeof HolidayEngine.renderAll === "function") {
        HolidayEngine.renderAll();
      }
    } else if (view === "ai-profile") {
      if (typeof AiProfileManager !== "undefined") AiProfileManager.renderForm();
    } else if (view === "aurora-ai") {
      if (typeof AuroraAiHub !== "undefined") AuroraAiHub.onEnterView();
    }
  },
};

const Router = {
  get validViews() {
    return ["home", "calendar", "notes", "holidays", "aurora-ai", "vision", "ai-profile", "settings"];
  },

  refreshElements() {
    this._panels = Array.from(document.querySelectorAll(".view[data-view-panel]"));
    this._navButtons = Array.from(document.querySelectorAll(".nav-item[data-view]"));
  },
  currentView: "",
  _panels: null,
  _navButtons: null,

  _canOpenView(view) {
    if (!view || !this.validViews.includes(view)) return false;
    if (view === "vision" || view === "ai-profile") {
      if (document.querySelector('.view[data-view-panel="aurora-ai"]')) return true;
    }
    return Boolean(document.querySelector(`.view[data-view-panel="${view}"]`));
  },

  _resolveInitialView() {
    const hashView = window.location.hash.replace(/^#/, "").trim();
    if (this._canOpenView(hashView)) return hashView;
    const sessView = sessionStorage.getItem("activeView");
    if (this._canOpenView(sessView)) return sessView;
    const dbView = DataStore.getUserSettings()?.lastView;
    if (this._canOpenView(dbView)) return dbView;
    let localView = "";
    try { localView = localStorage.getItem("auroraLastView") || ""; } catch (_) {}
    if (this._canOpenView(localView)) return localView;
    return "home";
  },

  init() {
    this._panels = Array.from(document.querySelectorAll(".view[data-view-panel]"));
    this._navButtons = Array.from(document.querySelectorAll(".nav-item[data-view]"));

    this._navButtons.forEach((btn) => {
      btn.addEventListener("click", () => this.navigate(btn.dataset.view));
    });

    window.addEventListener("hashchange", () => {
      const target = window.location.hash.replace(/^#/, "").trim() || "home";
      if (this.validViews.includes(target)) {
        this.navigate(target, { updateHash: false });
      }
    });

    const initial = this._resolveInitialView();
    this.navigate(initial, { updateHash: false, isInitial: true });
    if (this.currentView === "aurora-ai") ViewScheduler.flush("aurora-ai");
    if (window.location.hash !== `#${initial}`) {
      history.replaceState(null, "", `#${initial}`);
    }
  },

  navigate(view, { updateHash = true, isInitial = false } = {}) {
    let openPersonalizeAfter = false;
    if ((view === "vision" || view === "ai-profile") && document.querySelector('.view[data-view-panel="aurora-ai"]')) {
      openPersonalizeAfter = view === "ai-profile";
      view = "aurora-ai";
    }
    const panels = this._panels || Array.from(document.querySelectorAll(".view[data-view-panel]"));
    const navButtons = this._navButtons || Array.from(document.querySelectorAll(".nav-item[data-view]"));
    const panel = panels.find((p) => p.dataset.viewPanel === view);
    if (!panel) return;
    if (this.currentView === view && !isInitial) return;

    if (!isInitial) {
      PerfManager.beginViewSwitch(160);
    }

    if (this.currentView === "aurora-ai" && view !== "aurora-ai") AuroraAiHub.resetDraftTitle();
    if (this.currentView === "aurora-ai" && AuroraAiHub.settingsOpen) AuroraAiHub.closeSettingsDrawer();

    this.currentView = view;
    AuroraMotion.cancel(this);
    document.documentElement.classList.toggle("is-aurora-ai-view", view === "aurora-ai");
    panels.forEach((p) => p.classList.toggle("is-active", p === panel));
    if (!isInitial) {
      this._main ||= document.querySelector(".main-content");
      this._main?.scrollTo({top:0,behavior:"instant"});
      if (!document.documentElement.classList.contains("desktop-app")) window.scrollTo({top:0,behavior:"instant"});
    }
    navButtons.forEach((b) => {
      const active = b.dataset.view === view;
      b.classList.toggle("is-active", active);
      if (b.getAttribute("role") === "tab") b.setAttribute("aria-selected", String(active));
      else b.setAttribute("aria-pressed", String(active));
    });
    window.dispatchEvent(new Event("aurora:viewchange"));
    sessionStorage.setItem("activeView", view);
    try { localStorage.setItem("auroraLastView", view); } catch (_) {}
    if (!isInitial) {
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(()=>DataStore.saveLastView(view),240);
    }
    if (updateHash && window.location.hash !== `#${view}`) {
      window.location.hash = view;
    }

    // Flush deferred render for target view if marked dirty while hidden
    if (!isInitial) {
      const refreshClock = view === "home" && !ViewScheduler.dirty.home;
      // Let the tab selection paint before laying out a cold month and its form.
      // flush() checks the active view again if the user navigates away meanwhile.
      if (view === "calendar" && ViewScheduler.dirty.calendar &&
          CalendarView.viewMode === "month" && !$("calendarGrid")?.firstElementChild) {
        const details = $("dayDetailPanel");
        details?.classList.add("awaiting-grid");
        requestAnimationFrame(() => setTimeout(() => {
          try {
            ViewScheduler.flush(view);
          } finally {
            requestAnimationFrame(() => requestAnimationFrame(() => details?.classList.remove("awaiting-grid")));
          }
        }, 0));
      } else {
        ViewScheduler.flush(view);
      }
      if (refreshClock) ClockManager.render(true);
      if (view === "home") DailyAiActionEnhancer.scheduleSync();
      if (view === "notes") NotesView.resumeBatches();
      if (view === "aurora-ai") AuroraAiHub.renderSessionList();
      AmbientAiManager.renderAll();
    }
    const heading = panel.querySelector("h1, .ai-hub-chat-title");
    if (heading) AuroraMotion.play(this,[heading],true,null,4);
    if (openPersonalizeAfter && typeof AuroraAiHub !== "undefined") {
      setTimeout(() => AuroraAiHub.openSettingsDrawer(), 40);
    }
  },
};

const ClockManager = {
  timer: null,
  lastDate: "",
  lastMinute: "",
  _timeFormatter: new Intl.DateTimeFormat("tr-TR", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }),
  greeting(h) {
    if (h >= 5 && h <= 11) return "Günaydın";
    if (h >= 12 && h <= 17) return "İyi öğlenler";
    if (h >= 18 && h <= 22) return "İyi akşamlar";
    return "İyi geceler";
  },
  render(forceDom = false) {
    if (!forceDom && (document.hidden || window.__AURORA_DESKTOP_CTX__?.isSleeping)) {
      return;
    }
    // Some WebKit versions defer MediaQueryList events while a window is idle.
    const root = document.documentElement;
    if (root.dataset.themeChoice === "system" && ThemeManager.resolve("system") !== root.style.colorScheme) {
      ThemeManager.apply("system");
    }
    const now = new Date();
    const today = DateUtils.toLocalDateStr(now);
    const isHomeVisible = forceDom || !Router.currentView || Router.currentView === "home";

    if (isHomeVisible) {
      const name = DataStore.getUserSettings().name.trim();
      const greeting = this.greeting(now.getHours());
      const g = Regions.en() && greeting==="İyi öğlenler"?"Good afternoon":Regions.text(greeting);
      const greetEl = $("greetingTitle");
      const nextGreet = name ? `${g}, ${name}` : g;
      if (greetEl && greetEl.textContent !== nextGreet) greetEl.textContent = nextGreet;

      const dateEl = $("liveDate");
      if (dateEl && (forceDom || this.lastDate !== today || !dateEl.textContent)) {
        dateEl.textContent = DateUtils.formatLongTurkish(now);
      }

      const clockEl = $("liveClock");
      if (clockEl) {
        clockEl.textContent = this._timeFormatter.format(now);
        clockEl.setAttribute("datetime", now.toISOString());
      }
    }

    const minuteKey = `${today} ${DateUtils.pad(now.getHours())}:${DateUtils.pad(now.getMinutes())}`;
    const dateChanged = Boolean(this.lastDate && this.lastDate !== today);
    const minuteChanged = Boolean(this.lastMinute && this.lastMinute !== minuteKey);
    if ((forceDom || minuteChanged) && Router.currentView === "home" && typeof DayPlan !== "undefined") DayPlan.render();
    if ((forceDom || minuteChanged || dateChanged) && typeof AmbientAiManager !== "undefined") {
      AmbientAiManager.updateLiveClock(now);
    }
    if (dateChanged) {
      ViewScheduler.markDirty("home", "calendar", "notes", "holidays");
    } else if (minuteChanged) {
      const hasTimedToday = DataStore.getItemsByDate(today).some((it) => !it.completed && it.time);
      if (hasTimedToday) {
        ViewScheduler.markDirty("home", "notes");
      }
      if (Router.currentView === "calendar") {
        if (typeof CalendarView !== "undefined" && CalendarView.viewMode === "timeline") {
          CalendarView.tickNowLine();
        } else if (typeof CalendarView !== "undefined") {
          const calForm = $("calItemForm");
          const isTypingInCal = Boolean(calForm && calForm.contains(document.activeElement));
          if (!isTypingInCal) ViewScheduler.markDirty("calendar");
        }
      } else {
        ViewScheduler.dirty.calendar = true;
      }
    }
    this.lastDate = today;
    this.lastMinute = minuteKey;
  },
  start() {
    this.render();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.render(), 1000);
  },
};


const CommandPalette = {
  isOpen: false,
  selectedIndex: 0,
  currentResults: [],

  init() {
    const overlay = $("cmdOverlay");
    const input = $("cmdInput");
    if (!overlay || !input) return;

    const trigger = $("cmdPaletteBtn");
    trigger?.setAttribute("aria-controls","cmdOverlay");
    trigger?.setAttribute("aria-expanded","false");
    trigger?.setAttribute("aria-haspopup","dialog");
    trigger?.addEventListener("click", () => this.isOpen ? this.close() : this.open());
    $("homeCmdTriggerBtn")?.addEventListener("click", () => this.open());
    $("sidebarBrandBtn")?.addEventListener("click", () => Router.navigate("home"));

    // Title-bar and sidebar handlers also dismiss overlays in capture phase.
    // Consume the second press before it can dismiss and then reopen search.
    window.addEventListener("click", (e) => {
      if (!this.isOpen || !trigger?.contains(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      this.close();
    }, true);
    overlay.addEventListener("click", e => {
      if (e.target === overlay) this.close();
    });

    input.addEventListener("input", () => {
      this.selectedIndex = 0;
      this.render();
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        this.close();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (this.currentResults.length) {
          this.selectedIndex = (this.selectedIndex + 1) % this.currentResults.length;
          this.highlightSelection();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (this.currentResults.length) {
          this.selectedIndex = (this.selectedIndex - 1 + this.currentResults.length) % this.currentResults.length;
          this.highlightSelection();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = this.currentResults[this.selectedIndex];
        if (chosen && typeof chosen.run === "function") {
          this.close();
          chosen.run();
        }
      }
    });

    const preDrawer = typeof AuroraApi !== "undefined" ? AuroraApi.getPreloadedDrawerItems() : null;
    if (Array.isArray(preDrawer) && !Array.isArray(window.__AURORA_DRAWER_ITEMS__)) {
      window.__AURORA_DRAWER_ITEMS__ = preDrawer;
    }
    window.addEventListener("aurora:drawerchange", () => {
      if (this.isOpen) this.render();
    });

    if (!window.__auroraGlobalShortcutsBound) {
      window.__auroraGlobalShortcutsBound = true;
      document.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
          e.preventDefault();
          if (this.isOpen) this.close();
          else this.open();
          return;
        }
        if (e.key === "Escape" && this.isOpen) {
          this.close();
          return;
        }
        if (e.altKey && !e.ctrlKey && !e.metaKey) {
          const map = { "1": "home", "2": "calendar", "3": "notes", "4": "holidays", "5": "vision", "6": "settings" };
          if (map[e.key]) {
            e.preventDefault();
            Router.navigate(map[e.key]);
            return;
          }
          if (e.key.toLowerCase() === "t") {
            e.preventDefault();
            ThemeManager.toggle();
          }
        }
      });
    }
  },

  open() {
    const overlay = $("cmdOverlay");
    const input = $("cmdInput");
    if (!overlay || !input) return;
    if (this.isOpen) return;
    this.returnFocus = document.activeElement;
    this.isOpen = true;
    $("cmdPaletteBtn")?.setAttribute("aria-expanded","true");
    this.selectedIndex = 0;
    const dialog = $("cmdDialog");
    overlay.inert = false;
    overlay.removeAttribute("aria-hidden");
    overlay.classList.remove("is-hidden","is-closing");
    AuroraMotion.play(overlay,Array.from(dialog.children),true);
    input.value = "";
    this.render();
    if (!Array.isArray(window.__AURORA_DRAWER_ITEMS__)) {
      AuroraApi.drawer.list()
        .then((d) => {
          if (d && Array.isArray(d.items)) {
            window.__AURORA_DRAWER_ITEMS__ = d.items;
            if (this.isOpen) this.render();
          }
        })
        .catch(() => {});
    }
    input.focus({ preventScroll: true });
  },

  close() {
    const overlay = $("cmdOverlay");
    if (!overlay || !this.isOpen) return;
    this.isOpen = false;
    $("cmdPaletteBtn")?.setAttribute("aria-expanded","false");
    const previous = this.returnFocus;
    this.returnFocus = null;
    overlay.inert = true;
    if (previous?.isConnected) previous.focus({ preventScroll: true });
    if (this.isOpen) return;
    overlay.setAttribute("aria-hidden","true");
    overlay.classList.add("is-closing");
    AuroraMotion.play(overlay,[$("cmdDialog")],false,()=>{
      overlay.classList.add("is-hidden");
      overlay.classList.remove("is-closing");
    });
  },

  _buildCommands() {
    return [
      { kind: "Sayfa", title: "Ana Sayfa", meta: "Alt+1", run: () => Router.navigate("home") },
      { kind: "Sayfa", title: "Takvim", meta: "Alt+2", run: () => Router.navigate("calendar") },
      { kind: "Sayfa", title: "Notlar", meta: "Alt+3", run: () => Router.navigate("notes") },
      { kind: "Sayfa", title: "Tatil & Mola Fırsatları", meta: "Alt+4", run: () => Router.navigate("holidays") },
      { kind: "Sayfa", title: "Aurora AI", meta: "Alt+5", run: () => Router.navigate("aurora-ai") },
      { kind: "Sayfa", title: "Ayarlar", meta: "Alt+6", run: () => Router.navigate("settings") },
      { kind: "Komut", title: "Açık / Koyu Tema Değiştir", meta: "Alt+T", run: () => ThemeManager.toggle() },
      { kind: "Komut", title: "Odak zamanı bul", meta: "Haftalık yoğunluk ve boş saatler", run: () => DayPlan.open() },
      { kind: "Komut", title: "Yeni Not Oluştur", meta: "Notlar", run: () => { Router.navigate("notes"); NotesView.resetEditor(); $("noteTitleInput")?.focus(); } },
      { kind: "Komut", title: "Takvimi .ics Olarak Dışa Aktar", meta: "İndir", run: () => { AuroraApi.backup.exportIcs(); Toast.show("Takvim (.ics) indiriliyor"); } },
      { kind: "Komut", title: "JSON Yedek İndir", meta: "Yedek", run: () => { AuroraApi.backup.exportJson(); Toast.show("JSON yedek indiriliyor"); } },
    ];
  },

  render() {
    const listEl = $("cmdList");
    const input = $("cmdInput");
    if (!listEl) return;

    const q = DateTimeParser.normalize((input?.value || "").trim());
    const commands = this._buildCommands();

    const itemEntries = DataStore.getAllItems().map((it) => ({
      kind: it.type === "event" ? "Etkinlik" : "Not",
      title: it.title,
      meta: it.date ? `${DateUtils.formatFriendlyTurkish(it.date)}${it.time ? " · " + it.time : ""}` : "Tarihsiz",
      completed: Boolean(it.completed),
      searchHay: DateTimeParser.normalize(`${it.title} ${it.content} ${it.tags.join(" ")} ${it.date}`),
      run: () => {
        if (it.date) {
          CalendarView.focusDate(it.date);
          Router.navigate("calendar");
        } else {
          Router.navigate("notes");
          NotesView.loadForEdit(it.id);
        }
      },
    }));

    const drawerRaw = Array.isArray(window.__AURORA_DRAWER_ITEMS__) ? window.__AURORA_DRAWER_ITEMS__ : [];
    const drawerCatMap = { text: "Karalama · Metin", link: "Karalama · Link", image: "Karalama · Görsel" };
    const drawerEntries = drawerRaw.map((drw) => {
      let metaStr = "";
      if (drw.createdAt) {
        const dt = new Date(drw.createdAt);
        if (!Number.isNaN(dt.getTime())) {
          const dStr = DateUtils.toLocalDateStr(dt);
          const tStr = `${DateUtils.pad(dt.getHours())}:${DateUtils.pad(dt.getMinutes())}`;
          metaStr = `${DateUtils.formatFriendlyTurkish(dStr)} · ${tStr}`;
        }
      }
      if (!metaStr) {
        metaStr = drw.createdDate
          ? `${DateUtils.formatFriendlyTurkish(drw.createdDate)}${drw.createdTime ? " · " + drw.createdTime : ""}`
          : (drw.createdTime || "Karalama");
      }
      return {
        kind: drawerCatMap[drw.category] || "Karalama",
        title: drw.title || (drw.content ? String(drw.content).slice(0, 64) : "Karalama Kaydı"),
        meta: metaStr,
        completed: false,
        searchHay: DateTimeParser.normalize(
          `${drw.title || ""} ${drw.content || ""} ${drw.note || ""} ${drw.url || ""} ${drw.platform || ""} ${drw.createdDate || ""} cekmece`
        ),
        run: () => {
          if (window.AuroraDesktop && typeof window.AuroraDesktop.openDrawerItem === "function") {
            window.AuroraDesktop.openDrawerItem(drw.id);
          } else if (drw.category === "link" && drw.url) {
            window.open(drw.url, "_blank", "noopener");
          } else if (drw.content || drw.title) {
            navigator.clipboard?.writeText(drw.content || drw.title).then(() => Toast.show("Karalama kaydı panoya kopyalandı"));
          }
        },
      };
    });

    let results = [];
    if (!q) {
      results = [...commands.slice(0, 5), ...itemEntries.slice(0, 4), ...drawerEntries.slice(0, 4)];
    } else {
      const matchedItems = itemEntries.filter((x) => x.searchHay.includes(q)).slice(0, 6);
      const matchedDrawer = drawerEntries.filter((x) => x.searchHay.includes(q)).slice(0, 6);
      const matchedCmds = commands.filter((c) => DateTimeParser.normalize(`${c.title} ${c.kind} ${c.meta}`).includes(q));
      results = [...matchedItems, ...matchedDrawer, ...matchedCmds];
    }

    this.currentResults = results;
    if (this.selectedIndex >= results.length) this.selectedIndex = 0;

    listEl.innerHTML = "";
    if (!results.length) {
      listEl.innerHTML = `<div class="cmd-empty">Eşleşen kayıt veya komut bulunamadı.</div>`;
      return;
    }

    results.forEach((entry, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmd-item" + (idx === this.selectedIndex ? " is-selected" : "") + (entry.completed ? " is-completed" : "");
      btn.innerHTML = `
        <span class="cmd-item-left">
          <span class="cmd-kind-pill">${escapeHtml(entry.kind)}</span>
          <span class="cmd-item-title">${escapeHtml(entry.title)}</span>
        </span>
        <span class="cmd-item-meta">${escapeHtml(entry.meta)}</span>
      `;
      btn.addEventListener("mouseenter", () => {
        this.selectedIndex = idx;
        this.highlightSelection();
      });
      btn.addEventListener("click", () => {
        this.close();
        entry.run();
      });
      listEl.appendChild(btn);
    });
  },

  highlightSelection() {
    const listEl = $("cmdList");
    if (!listEl) return;
    listEl.querySelectorAll(".cmd-item").forEach((el, idx) => {
      el.classList.toggle("is-selected", idx === this.selectedIndex);
    });
  },
};

// ==========================================================================
// AI Settings Enhancer, Personalization Profile & Ambient Insights
// ==========================================================================
