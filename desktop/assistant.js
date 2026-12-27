// Render and apply only IDs from the native command catalogue. Never resolve
// a client method, CSS selector or shell command from assistant text.
(() => {
  const pages = new Set(["home","calendar","notes","holidays","settings"]);
  const sections = new Map([
    ["aiKey","aiSettingsCard"],["themePage","themeSelector"],["desktopPage","desktopSettingsCard"],
    ["notifPage","desktopPrefNotify"],["updatesPage","desktopPrefAutoUpdate"],["backupPage","backupSettingsCard"]
  ]);
  const calendar = new Map([["today","timeline"],["tomorrow","timeline"],["week","week"],
    ["nextWeek","week"],["month","month"]]);
  const nativePrefs = new Set(["notifyEnabled","autoBackup","autoUpdateCheck","clipboardWatch",
    "autoStart","closeToTray","alwaysOnTop","ecoSleepOnBlur"]);
  const element = id => document.getElementById(id);

  async function setting(key, value, ctx) {
    if (nativePrefs.has(key)) {
      const result = await AuroraApi.desktop.setDesktopPref(key, value);
      if (result?.ok !== true || result.value !== value) return false;
      ctx.applyStatusToUi({[key]:value});
      return true;
    }
    if (key === "glass" || key === "lite") {
      const checkbox = element(key === "glass" ? "desktopPrefGlass" : "desktopPrefLite");
      if (!checkbox || checkbox.disabled) return false;
      checkbox.checked = value;
      checkbox.dispatchEvent(new Event("change",{bubbles:true}));
      return key === "glass" ? (document.documentElement.dataset.glass !== "off") === value
        : window.AuroraPerf.forceLite === value;
    }
    if (!["aiAmbientEnabled","aiAutoOrganize"].includes(key)) return false;
    if (!await AiProfileManager.savePreferences({[key]:value})) return false;
    AiProfileManager.renderForm();
    if (key === "aiAmbientEnabled") {
      AiProfileManager.ambientEnabled = value;
      if (value) AmbientAiManager.refresh(false);
      else AmbientAiManager.clearAll();
    }
    return DataStore.getUserSettings()[key] === value;
  }

  async function execute(id) {
    const ctx = window.__AURORA_DESKTOP_CTX__;
    const focus = ctx?.FocusStudio;
    const sound = ctx?.AmbientAudio;
    if (id === "chains") {
      Router.navigate("home");
      HabitChains.render();
      const card = element("habitChains");
      if (!card || Router.currentView !== "home") return false;
      card.scrollIntoView({block:"center", behavior:matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"});
      card.querySelector("[aria-controls=chainForm]")?.focus({preventScroll:true});
      return true;
    }
    if (pages.has(id)) {
      Router.navigate(id);
      return Router.currentView === id;
    }
    if (sections.has(id)) {
      Router.navigate("settings");
      const target = element(sections.get(id));
      if (!target || Router.currentView !== "settings") return false;
      requestAnimationFrame(() => target.scrollIntoView({block:"center"}));
      return true;
    }
    if (calendar.has(id)) {
      const date = DateUtils.addDays(new Date(), id === "tomorrow" ? 1 : id === "nextWeek" ? 7 : 0);
      const day = DateUtils.toLocalDateStr(date);
      const mode = calendar.get(id);
      CalendarView.focusDate(day);
      Router.navigate("calendar");
      document.querySelector('[data-cal-mode="'+mode+'"]')?.click();
      return Router.currentView === "calendar" && CalendarView.selectedDate === day && CalendarView.viewMode === mode;
    }
    if (id === "aiPrefs") {
      Router.navigate("aurora-ai");
      AuroraAiHub.openSettingsDrawer();
      return AuroraAiHub.settingsOpen;
    }
    if (["light","dark","system"].includes(id)) {
      if (!await AiProfileManager.savePreferences({theme:id})) return false;
      ThemeManager.apply(id);
      return document.documentElement.dataset.themeChoice === id;
    }
    const toggle = /^([a-zA-Z]+)\.(on|off)$/.exec(id);
    if (toggle) return setting(toggle[1],toggle[2] === "on",ctx);
    if (id === "drawer") { ctx.WorkspaceDrawer.open(); return ctx.WorkspaceDrawer.isOpen; }
    if (id === "search") { CommandPalette.open(); return CommandPalette.isOpen; }
    if (id === "studio") { if (!focus.isOpen) focus.togglePopover(); return focus.isOpen; }
    if (id === "pause") { focus.stop(); return !focus.running; }
    if (id === "resume") { focus.start(); return focus.running; }
    if (id === "zen") { focus.openZen(); return focus.zenOpen; }
    if (id === "quiet") { sound.stop(); return !sound.activeType; }
    if (["rain","wind","cafe","fire"].includes(id)) return sound.play(id);
    if (id === "study" || /^focus\.(5|15|25|45|60)$/.test(id)) {
      if (focus.running || (focus.remainingSec > 0 && focus.remainingSec < focus.totalSec)) {
        Toast.show("Mevcut sayacı değiştirmedim. Önce bitir veya sıfırla.");
        return false;
      }
      const minutes = id === "study" ? 25 : Number(id.split(".")[1]);
      const preset = document.querySelector('[data-pomo-min="'+minutes+'"]');
      if (!preset) return false;
      if (id === "study" && !await sound.play("rain")) return false;
      if (focus.running) return false;
      preset.click();
      focus.start();
      if (id === "study") focus.openZen();
      return focus.running && focus.totalSec === minutes*60 && (id !== "study" || focus.zenOpen);
    }
    if (id === "vault") return await AuroraApi.desktop.openVaultFolder() === true;
    if (["backup","exportIcs","exportJson"].includes(id)) {
      await DataStore.whenWritesSettled();
      const result = id === "backup" ? await AuroraApi.desktop.backupNow()
        : await AuroraApi.desktop.exportFile(id === "exportIcs" ? "ics" : "json");
      return result?.ok === true;
    }
    return false;
  }

  async function run(action) {
    if (action?.op !== "appControl" || typeof action.id !== "string") return false;
    try { return await execute(action.id) === true; }
    catch { return false; }
  }

  window.AuroraControls = {
    async runDirect(steps) {
      const results = [];
      for (const step of steps.slice(0,3)) {
        if (step.confirm !== false) break;
        const ok = await run(step);
        results.push(ok);
        if (!ok) {
          Toast.show("Uygulanamadı · "+step.label);
          break;
        }
      }
      return results;
    },
    button(step) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ai-hub-act-btn";
      btn.textContent = step.label;
      btn.onclick = async () => {
        if (btn.disabled) return;
        btn.disabled = true;
        const ok = await run(step);
        if (ok) btn.textContent = step.label + " · Uygulandı";
        else { btn.disabled = false; Toast.show("İşlem uygulanamadı veya iptal edildi."); }
      };
      return btn;
    }
  };
})();
