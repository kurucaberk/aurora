document.addEventListener("DOMContentLoaded", () => {
  const safeInit = (name, fn) => {
    try {
      fn();
    } catch (e) {
      console.error(`[INIT ERROR] ${name}:`, e);
    }
  };

  safeInit("PerfManager", () => PerfManager.init());
  safeInit("DataStore", () => DataStore.init());
  safeInit("ThemeManager", () => {
    ThemeManager.ensureSystemOption();
    ThemeManager.initSystemListener();
    ThemeManager.apply(DataStore.getUserSettings().theme);
  });
  safeInit("SidebarCleanup", () => {
    ["sidebarBrandBtn", "cmdPaletteBtn", "themeToggleBtn"].forEach((id) => $(id)?.remove());
    document.querySelectorAll(".sidebar-brand, .sidebar-footer").forEach((el) => el.remove());
    const lockSeasonBadge = () => {
      const root = $("view-settings");
      if (!root) return;
      root.querySelectorAll("span, div, p, strong, small, button").forEach((el) => {
        if (el.children.length > 1) return;
        const txt = (el.textContent || "").trim().toLocaleLowerCase("tr-TR");
        if (txt.includes("sezon aktif")) {
          el.dataset.staticBadge = "1";
          el.style.cursor = "default";
          el.style.pointerEvents = "none";
          el.style.userSelect = "none";
        }
      });
    };
    lockSeasonBadge();
    setTimeout(lockSeasonBadge, 600);
  });
  safeInit("StripPrioStars", () => stripPriorityStarsInDom(document));
  safeInit("AiProfileManager", () => AiProfileManager.init());
  safeInit("AuroraAiHub", () => AuroraAiHub.init());
  safeInit("Router", () => Router.init());
  safeInit("HomeView", () => HomeView.init());
  safeInit("NotesView", () => NotesView.init());
  safeInit("CalendarView", () => CalendarView.init());
  safeInit("SettingsView", () => SettingsView.init());
  safeInit("ClockManager", () => ClockManager.start());
  safeInit("VisionView", () => VisionView.init());
  safeInit("AiSettingsEnhancer", () => AiSettingsEnhancer.init());
  safeInit("AmbientAiManager", () => AmbientAiManager.init());
  safeInit("DailyAiActionEnhancer", () => DailyAiActionEnhancer.init());
  safeInit("CommandPalette", () => CommandPalette.init());

  $("themeToggleBtn")?.addEventListener("click", () => ThemeManager.toggle());

  DataStore.subscribe((_, type, changedKeys) => {
    if (type === "items") {
      ViewScheduler.markDirty("home", "notes", "calendar");
      DailyAiActionEnhancer.scheduleSync();
      AmbientAiManager.scheduleRefresh();
    } else if (type === "settings") {
      const keys = Array.isArray(changedKeys) ? changedKeys : null;
      const onlyUiMeta = keys && keys.every((k) => k === "lastView" || k === "theme");
      if (!onlyUiMeta) AiProfileManager.syncStatusFromServer();
      const roleChanged = !keys || keys.includes("role") || keys.includes("roleConfig");
      const nameChanged = !keys || keys.includes("name");
      if (nameChanged) ClockManager.render(Router.currentView === "home");
      if (roleChanged) {
        HomeView.renderRoleBadge();
        ViewScheduler.markDirty("settings", "calendar", "holidays");
      }
    }
  });
});
