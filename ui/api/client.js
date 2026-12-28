/**
 * Aurora Unified API Client Facade
 * Single entry point for all UI & Desktop modules:
 * - Backend CRUD, Schedule, Backup & AI calls (via active adapter: Tauri / Demo)
 * - Native Desktop Bridge calls (via Tauri IPC bridge or Web Demo no-op)
 * - Preloaded initial state access (single reader of window.__AURORA_PRELOAD__)
 * - Lightweight internal event bus (replaces monkey-patching window.fetch)
 */
(() => {
  const backend =
    window.__AURORA_DEMO_ADAPTER__ ||
    window.__AURORA_TAURI_ADAPTER__;
  const bridge = window.__AURORA_BRIDGE_ADAPTER__ || {
    name: "noop",
    isAvailable: () => false,
    onReady: () => {},
  };

  const _listeners = new Map();
  let _preloadCache = undefined;

  function on(eventName, fn) {
    if (typeof fn !== "function") return () => {};
    if (!_listeners.has(eventName)) _listeners.set(eventName, new Set());
    _listeners.get(eventName).add(fn);
    return () => _listeners.get(eventName)?.delete(fn);
  }

  function emit(eventName, payload) {
    const set = _listeners.get(eventName);
    if (!set) return;
    set.forEach((fn) => {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[AuroraApi] Event "${eventName}" listener error:`, err);
      }
    });
  }

  function getPreload() {
    if (_preloadCache === undefined) {
      if (window.__AURORA_PRELOAD__ && typeof window.__AURORA_PRELOAD__ === "object") {
        _preloadCache = window.__AURORA_PRELOAD__;
      } else if (backend && typeof backend.getInitialState === "function") {
        _preloadCache = backend.getInitialState();
      } else {
        _preloadCache = null;
      }
    }
    return _preloadCache;
  }

  function isDesktop() {
    return document.documentElement.classList.contains("desktop-app");
  }

  const AuroraApi = {
    get adapterName() {
      return backend ? backend.name : "none";
    },

    isDesktop,

    isDemo() {
      return Boolean(backend && backend.name === "demo");
    },

    isBackendAvailable() {
      return Boolean(backend && backend.isAvailable());
    },

    getPreload,

    getPreloadedDrawerItems() {
      const pre = getPreload();
      return Array.isArray(pre?.drawerItems) ? pre.drawerItems.slice() : null;
    },

    events: { on, emit },

    state: {
      get: () => backend.state.get(),
    },

    settings: {
      update: (payload) => backend.settings.update(payload),
    },

    items: {
      create: (item) => backend.items.create(item),
      createWeek: (week) => backend.items.createWeek(week),
      update: (id, item) => backend.items.update(id, item),
      delete: (id) => backend.items.delete(id),
    },

    habits: {
      update: (profile) => backend.habits.update(profile),
    },

    drawer: {
      list: () => backend.drawer.list(),
      create: (payload) => backend.drawer.create(payload),
      update: (id, payload) => backend.drawer.update(id, payload),
      delete: (id) => backend.drawer.delete(id),
      getImageUrl: (filename) => backend.drawer.getImageUrl(filename),
      fetchImageBlob: (filename) => backend.drawer.fetchImageBlob(filename),
    },

    schedule: {
      getDay: (dateStr) => backend.schedule.getDay(dateStr),
      autoSlot: (payload) => backend.schedule.autoSlot(payload),
      resolveConflicts: (dateStr) => backend.schedule.resolveConflicts(dateStr),
    },

    backup: {
      exportJson: () => backend.backup.exportJson(),
      exportIcs: () => backend.backup.exportIcs(),
      importJson: (data) => backend.backup.importJson(data),
      importIcs: (icsText) => backend.backup.importIcs(icsText),
    },

    ai: {
      getDaily: async (force = false) => {
        const res = await backend.ai.getDaily(force);
        if (res && res.data && Array.isArray(res.data.quickActions)) {
          emit("ai:daily", res);
        }
        return res;
      },
      getAmbient: (force = false) => backend.ai.getAmbient(force),
      getStatus: () => backend.ai.getStatus(),
      test: (payload) => backend.ai.test(payload),
      plan: (payload) => backend.ai.plan(payload),
      chat: (payload) => backend.ai.chat(payload),
      vision: (payload) => backend.ai.vision(payload),
      parseQuick: (payload) => backend.ai.parseQuick(payload),
      organize: () => backend.ai.organize(),
      polish: (payload) => backend.ai.polish(payload),
      optimizePrompt: (payload) => backend.ai.optimizePrompt(payload),
      sessions: {
        list: () => backend.ai.sessions.list(),
        search: (query, trash) => backend.ai.sessions.search(query,trash),
        organize: (ids,op,group="") => backend.ai.sessions.organize(ids,op,group),
        generateTitle: (id,expected) => backend.ai.sessions.generateTitle(id,expected),
        create: (title) => backend.ai.sessions.create(title),
        get: (id) => backend.ai.sessions.get(id),
        rename: (id, title) => backend.ai.sessions.rename(id, title),
        delete: (id) => backend.ai.sessions.delete(id),
      },
    },

    desktop: bridge,
  };

  window.AuroraApi = AuroraApi;
})();
