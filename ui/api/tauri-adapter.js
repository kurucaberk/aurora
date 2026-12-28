/**
 * Aurora Tauri 2 Native Adapter
 * Replaces HTTP (server.py) and PyWebView (desktop_app.py) with direct Tauri invoke IPC.
 * Registers both __AURORA_TAURI_ADAPTER__ (data/AI) and __AURORA_BRIDGE_ADAPTER__ (desktop shell).
 */
(() => {
  function getTauriCore() {
    return window.__TAURI__ && window.__TAURI__.core ? window.__TAURI__.core : null;
  }

  function getTauriEvent() {
    return window.__TAURI__ && window.__TAURI__.event ? window.__TAURI__.event : null;
  }

  async function invoke(cmd, args = {}) {
    const core = getTauriCore();
    if (!core || typeof core.invoke !== "function") {
      throw new Error("Tauri IPC kullanılamıyor");
    }
    return await core.invoke(cmd, args);
  }

  async function invokeSafe(cmd, args = {}) {
    try {
      return await invoke(cmd, args);
    } catch (err) {
      console.warn(`[AuroraTauri] ${cmd} error:`, err);
      return null;
    }
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || "").split(",");
    const mimeMatch = /^data:([^;]+);base64$/i.exec(parts[0] || "");
    const mime = mimeMatch ? mimeMatch[1] : "image/png";
    const bin = atob(parts[1] || "");
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  const isWin = /Windows/i.test(navigator.userAgent || "");

  // --- Backend Adapter (Data, Schedule, Drawer, Backup, AI) ---
  const TauriBackendAdapter = {
    name: "tauri",
    isAvailable: () => Boolean(getTauriCore()),

    state: {
      get: () => invokeSafe("get_state"),
    },

    settings: {
      update: (payload) => invokeSafe("update_settings", { payload }),
    },

    items: {
      create: (item) => invokeSafe("create_item", { item }),
      createWeek: (week) => invokeSafe("create_week", { week }),
      update: (id, item) => invokeSafe("update_item", { id, item }),
      delete: (id) => invokeSafe("delete_item", { id }),
    },

    habits: {
      update: (profile) => invokeSafe("update_habit_profile", { profile }),
    },

    drawer: {
      list: () => invokeSafe("list_drawer_items"),
      create: (payload) => invoke("create_drawer_item", { payload }),
      update: (id, payload) => invoke("update_drawer_item", { id, payload }),
      delete: (id) => invoke("delete_drawer_item", { id }),
      getImageUrl: (filename) => {
        const enc = encodeURIComponent(filename);
        return isWin
          ? `http://aurora-vault.localhost/image/${enc}`
          : `aurora-vault://localhost/image/${enc}`;
      },
      fetchImageBlob: async (filename) => {
        const dataUrl = await invoke("read_vault_image_data_url", { filename });
        return dataUrlToBlob(dataUrl);
      },
    },

    schedule: {
      getDay: (dateStr) => invokeSafe("get_schedule_day", { date: dateStr }),
      autoSlot: (payload) => invoke("auto_slot_schedule", { payload }),
      resolveConflicts: (dateStr) => invoke("resolve_schedule_conflicts", { date: dateStr }),
    },

    backup: {
      exportJson: () => invokeSafe("export_file", { kind: "json" }),
      exportIcs: () => invokeSafe("export_file", { kind: "ics" }),
      importJson: (data) => invoke("import_json", { data }),
      importIcs: (icsText) => invoke("import_ics", { icsText }),
    },

    ai: {
      getDaily: (force = false) => invoke("ai_get_daily", { force: Boolean(force) }),
      getAmbient: (force = false) => invokeSafe("ai_get_ambient", { force: Boolean(force) }),
      getStatus: () => invokeSafe("ai_get_status"),
      test: (payload) => invoke("ai_test", { payload }),
      plan: (payload) => invoke("ai_plan", { payload }),
      chat: async (payload) => {
      const result = await invoke("ai_chat", {payload});
      // This field is issued only by Rust's direct parser, never by model responses.
      if (!Array.isArray(result?.localControls)) return result;
      const localResults = await window.AuroraControls.runDirect(result.localControls);
      return invoke("ai_chat", {payload:{...payload, localResults}});
    },
      vision: (payload) => invoke("ai_vision", { payload }),
      parseQuick: (payload) => invoke("ai_parse_quick", { payload }),
      organize: () => invoke("ai_organize"),
      polish: (payload) => invoke("ai_polish", { payload }),
      optimizePrompt: (payload) => invoke("ai_optimize_prompt", { payload }),
      sessions: {
        list: () => invokeSafe("list_chat_sessions"),
        search: (query, trash) => invoke("search_chats",{query,trash}),
        organize: (ids, op, group) => invoke("organize_chats",{ids,op,group}),
        generateTitle: (id,expected) => invoke("generate_chat_title",{id,expected}),
        create: (title) => invoke("create_chat_session", { title: String(title || "Yeni Sohbet") }),
        get: (id) => invokeSafe("get_chat_session", { id }),
        rename: (id, title) => invoke("rename_chat_session", { id, title }),
        delete: (id) => invoke("delete_chat_session", { id }),
      },
    },
  };

  // --- Desktop Native Bridge Adapter ---
  const TauriBridgeAdapter = {
    name: "tauri",

    isAvailable: () => Boolean(getTauriCore()),

    onReady(callback) {
      if (typeof callback !== "function") return;
      if (getTauriCore()) {
        queueMicrotask(() => callback());
      } else {
        setTimeout(() => {
          if (getTauriCore()) callback();
        }, 60);
      }
    },

    minimize: () => invokeSafe("desktop_minimize"),
    toggleMaximize: () => invokeSafe("desktop_toggle_maximize"),
    startDrag: () => invokeSafe("desktop_start_drag"),
    startResize: (edge) => invokeSafe("desktop_start_resize", { edge }),
    closeWindow: () => invokeSafe("desktop_close_window"),
    quitApp: () => invokeSafe("desktop_quit_app"),
    uninstallApp: () => invoke("desktop_uninstall"),
    toggleOnTop: () => invokeSafe("desktop_toggle_on_top"),
    toggleMiniMode: () => invokeSafe("desktop_toggle_mini_mode"),
    setOpacity: (pct) => invokeSafe("desktop_set_opacity", { pct: Number(pct) || 100 }),
    setTitlebarTheme: (theme) => invokeSafe("desktop_set_titlebar_theme", { theme: String(theme || "light") }),
    notifyAppReady: () => invokeSafe("desktop_notify_app_ready"),

    getDesktopStatus: () => invokeSafe("desktop_get_status"),
    setDesktopPref: (key, value) => invokeSafe("desktop_set_pref", { key, value }),
    ambientRecording: name => invoke("ambient_recording", {name}),
    recordFocusMinutes: (minutes) => invokeSafe("desktop_record_focus_minutes", { minutes: Number(minutes) || 1 }),

    getScratchpad: () => invokeSafe("desktop_get_scratchpad"),
    saveScratchpad: (text) => invokeSafe("desktop_save_scratchpad", { text: String(text || "") }),
    readClipboardSmart: () => invokeSafe("desktop_read_clipboard_smart"),
    openWindowsClipboardHistory: () => invokeSafe("desktop_open_clipboard_history"),

    openExternalUrl: (url) => invokeSafe("desktop_open_external_url", { url: String(url || "") }),
    openVaultFolder: () => invokeSafe("desktop_open_vault_folder"),
    openVaultImage: (filename) => invokeSafe("desktop_open_vault_image", { filename: String(filename || "") }),
    syncVaultNow: () => invokeSafe("desktop_sync_vault_now"),
    pickPinnedItem: (kind = "file") => invokeSafe("desktop_pick_pinned_item", { kind }),
    removePinnedItem: (id) => invokeSafe("desktop_remove_pinned_item", { id }),
    openLocalPath: (path) => invokeSafe("desktop_open_local_path", { path: String(path || "") }),
    backupNow: () => invokeSafe("desktop_backup_now"),
    exportFile: (kind = "json") => invokeSafe("export_file", { kind }),

    captureScreenForVision: () => invokeSafe("desktop_capture_screen"),
    openScreenPermissionSettings: () => invokeSafe("desktop_open_screen_permission_settings"),
    captureClipboardImage: () => invokeSafe("desktop_capture_clipboard_image"),
    sendNotification: (title, message) =>
      invokeSafe("desktop_send_notification", { title: String(title || "Aurora"), message: String(message || "") }),
    checkForUpdates: (repoOverride = "") =>
      invokeSafe("desktop_check_updates", { repoOverride: String(repoOverride || "") }),
    prepareUpdate: (downloadUrl, assetName, automatic, relaunch = false) =>
      invoke("desktop_prepare_update", { downloadUrl, assetName, automatic, relaunch: Boolean(relaunch) }),
    downloadUpdate: (downloadUrl,assetName,reveal) => invoke("desktop_download_update",{downloadUrl,assetName,reveal}),
    applyUpdate: (downloadUrl = "", assetName = "") =>
      invokeSafe("desktop_apply_update", {
        downloadUrl: String(downloadUrl || ""),
        assetName: String(assetName || ""),
      }),
  };

  // --- Forward Tauri Backend Events -> window.AuroraDesktop callbacks ---
  function wireTauriEvents() {
    const ev = getTauriEvent();
    if (!ev || typeof ev.listen !== "function") return;

    const bind = (eventName, fnName) => {
      ev.listen(eventName, (e) => {
        const d = window.AuroraDesktop;
        if (d && typeof d[fnName] === "function") {
          d[fnName](e.payload);
        }
      }).catch(() => {});
    };

    ev.listen("aurora:scheduled", () => {
      if (typeof DataStore !== "undefined" && DataStore.state) DataStore.syncFromServer();
    }).catch(() => {});
    bind("aurora:update-progress", "onUpdateProgress");
    bind("aurora:quick-capture", "onGlobalQuickCapture");
    bind("aurora:open-drawer", "onGlobalOpenDrawer");
    bind("aurora:smart-clipboard", "onSmartClipboard");
    bind("aurora:captured-screen", "receiveCapturedScreen");
    bind("aurora:sleep-state", "setSleepState");
    bind("aurora:sync-pin", "syncPinState");
    bind("aurora:sync-mini", "syncMiniState");
    bind("aurora:sync-max", "syncMaxState");
    bind("aurora:screen-permission-needed", "showScreenPermissionModal");
  }

  window.__AURORA_TAURI_ADAPTER__ = TauriBackendAdapter;
  window.__AURORA_BRIDGE_ADAPTER__ = TauriBridgeAdapter;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", wireTauriEvents, { once: true });
  } else {
    wireTauriEvents();
  }
})();
