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
  safeInit("StripPrioStars", () => stripPriorityStarsInDom(document));
  safeInit("AiProfileManager", () => AiProfileManager.init());
  safeInit("AuroraAiHub", () => AuroraAiHub.init());
  safeInit("ProfileShortcut", mountProfileShortcut);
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
      ViewScheduler.markDirty("home", "notes", "calendar", "holidays");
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
        ViewScheduler.markDirty("home", "settings", "calendar", "holidays");
      }
    }
  });
});

// The same settings control lives in the mobile tab bar and desktop profile slot.
function mountProfileShortcut() {
  const settings = document.querySelector('.sidebar [data-view="settings"]');
  const nav = document.querySelector(".sidebar .nav-list");
  const actions = document.querySelector(".sidebar-footer");
  if (!settings || !nav || !actions) return;
  const wide = matchMedia("(min-width: 769px)");
  const initials = document.createElement("span");
  initials.className = "profile-initials";
  initials.setAttribute("aria-hidden","true");
  settings.append(initials);
  const syncName = () => {
    const name = (DataStore.getUserSettings()?.name || "").trim();
    const parts = name.split(/\s+/);
    const letters = parts.length > 1 ? [parts[0],parts.at(-1)] : parts;
    initials.textContent = letters.map(word=>Array.from(word)[0]).join("").toLocaleUpperCase("tr-TR") || "A";
    settings.setAttribute("aria-label", wide.matches ? (name || "Profil") + " · Ayarlar ve tema" : "Ayarlar");
  };
  const layout = () => {
    (wide.matches ? actions : nav).append(settings);
    if (wide.matches) {
      settings.removeAttribute("role");
      settings.removeAttribute("aria-selected");
      settings.setAttribute("aria-pressed",String(settings.classList.contains("is-active")));
    } else {
      settings.removeAttribute("aria-pressed");
      settings.setAttribute("role","tab");
      settings.setAttribute("aria-selected",String(settings.classList.contains("is-active")));
    }
    settings.title = wide.matches ? "Profil, ayarlar ve tema (Alt+6)" : "Ayarlar";
    syncName();
  };
  layout();
  wide.addEventListener("change",layout);
  DataStore.subscribe((_,type)=>{ if(type==="settings") syncName(); });
}
