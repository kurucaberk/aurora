/**
 * Aurora Desktop Shell
 * Custom titlebar, 8-edge resize handles, status bar, update flow, clipboard banner,
 * desktop settings card, shortcuts, and bootstrap lifecycle.
 */
(() => {
  const ctx = window.__AURORA_DESKTOP_CTX__;
  if (!ctx) return;
  const {
    isMac,
    desktopBridge,
    showToast,
    esc,
    formatUpdateDateTr,
    downloadEstimate,
    setSleepState,
    closeOpacityPopover,
    PluginManager,
    ViewHistory,
    FocusStudio,
    WorkspaceDrawer,
    icons: {
      SVG_CHECK, SVG_CLOSE, SVG_REFRESH, SVG_DOWNLOAD,
      SVG_FOLDER, SVG_FILE, SVG_IMAGE, SVG_CLIPBOARD, SVG_COPY, SVG_EDIT,
      SVG_EXTERNAL, SVG_PIN,
    },
  } = ctx;

  /* Custom Frameless Titlebar */
  const ICON_MAX = `<svg width="11" height="11" viewBox="0 0 12 12"><rect x="2" y="2" width="8" height="8" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.35"/></svg>`;
  const ICON_RESTORE = `<svg width="11" height="11" viewBox="0 0 12 12"><rect x="1.8" y="3.5" width="6.5" height="6.5" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M3.8 3.5V2.5A1.2 1.2 0 0 1 5 1.3h4.5a1.2 1.2 0 0 1 1.2 1.2V7a1.2 1.2 0 0 1-1.2 1.2H8.3" fill="none" stroke="currentColor" stroke-width="1.25"/></svg>`;

  function mountTitlebar() {
    if (document.getElementById("auroraTitlebar")) return;

    const bar = document.createElement("header");
    bar.id = "auroraTitlebar";
    bar.className = "aurora-titlebar";
    bar.setAttribute("data-tauri-drag-region", "");
    bar.innerHTML = `
      <div class="tb-left" data-win-drag="1">
        <div class="tb-brand" data-win-drag="1">
          <img src="aurora-logo.png" alt="Aurora" class="tb-logo" draggable="false" />
          <div class="tb-brand-text" data-win-drag="1">
            <span class="tb-app-name">Aurora</span>
            <span class="tb-app-ver" id="tbAppVersion"></span>
          </div>
        </div>
        <div class="tb-nav-history">
          <button type="button" class="tb-nav-btn" id="tbBackBtn" title="Geri (${isMac ? "⌥←" : "Alt+←"})" aria-label="Geri" disabled>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>
          </button>
          <button type="button" class="tb-nav-btn" id="tbForwardBtn" title="İleri (${isMac ? "⌥→" : "Alt+→"})" aria-label="İleri" disabled>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
          </button>
        </div>
        <button type="button" class="tb-next-event is-hidden" id="tbNextEventBtn" tabindex="-1" title="Sıradaki kaydı Takvim'de aç">
          <span class="tb-next-dot"></span>
          <span class="tb-next-text" id="tbNextEventText"></span>
        </button>
      </div>

      <div class="tb-center" id="tbDragCenter" data-win-drag="1" data-tauri-drag-region=""></div>

      <div class="tb-right">
        <div class="tb-tools">
          <button id="tbUpdate" type="button" class="tb-tool-btn" aria-label="Güncellemeleri denetle" title="Güncellemeleri denetle">${SVG_DOWNLOAD}<span>Güncelle</span></button>
          <button type="button" class="tb-tool-btn" tabindex="-1" id="tbPomoBtn" title="Odak Stüdyosu (Pomodoro + Ortam Sesleri + Zen)">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"></circle><polyline points="12 9 12 13 15 15"></polyline><line x1="9" y1="2" x2="15" y2="2"></line></svg>
            <span class="tb-pomo-time" id="tbPomoBtnText">25:00</span>
          </button>

          <button type="button" class="tb-tool-btn" tabindex="-1" id="tbDrawerBtn" title="Çekmece (${isMac ? "⌘⇧D / ⌘⌥D" : "Ctrl+Shift+D / Ctrl+Alt+D"})">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"></rect><line x1="3" y1="10" x2="21" y2="10"></line><line x1="9" y1="15" x2="15" y2="15"></line></svg>
            <span class="tb-tool-label">Çekmece</span>
          </button>

          <button type="button" class="tb-tool-btn" tabindex="-1" id="tbVisionSnapBtn" title="Ekranı Tara → Görsel AI (${isMac ? "⌘⌥S" : "Ctrl+Alt+S"}) · Sağ tık: Panodaki görseli tara">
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

    for (const btn of bar.querySelectorAll("button[tabindex]")) {
      btn.tabIndex = 0;
      if (!btn.hasAttribute("aria-label")) btn.setAttribute("aria-label",btn.title);
    }
    document.body.prepend(bar);

    bar.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      if (e.target.closest("button, input, select, textarea, a")) return;
      const api = desktopBridge();
      if (api && typeof api.startDrag === "function") {
        e.preventDefault();
        api.startDrag();
      }
    });

    bar.addEventListener("dblclick", (e) => {
      if (e.target.closest("button, input, select, textarea, a")) return;
      desktopBridge()?.toggleMaximize();
    });

    document.getElementById("tbBackBtn")?.addEventListener("click", () => ViewHistory.back());
    document.getElementById("tbForwardBtn")?.addEventListener("click", () => ViewHistory.forward());

    document.getElementById("tbMinBtn")?.addEventListener("click", () => desktopBridge()?.minimize());
    document.getElementById("tbMaxBtn")?.addEventListener("click", () => desktopBridge()?.toggleMaximize());
    document.getElementById("tbCloseBtn")?.addEventListener("click", () => desktopBridge()?.closeWindow());

    document.getElementById("tbPinBtn")?.addEventListener("click", async () => {
      const api = desktopBridge();
      if (!api) return;
      const next = await api.toggleOnTop();
      syncPinState(Boolean(next));
      showToast(next ? "Pencere üstte sabitlendi" : "Üstte tutma kapatıldı");
    });

    document.getElementById("tbMiniBtn")?.addEventListener("click", async () => {
      const api = desktopBridge();
      if (!api) return;
      const next = await api.toggleMiniMode();
      syncMiniState(Boolean(next));
      showToast(next ? "Mini Odak Modu açıldı" : "Normal pencere boyutuna dönüldü");
    });

    const snapBtn = document.getElementById("tbVisionSnapBtn");
    snapBtn?.addEventListener("click", async () => {
      const api = desktopBridge();
      if (!api) return;
      showToast("Ekran görüntüsü alınıyor...");
      const res = await api.captureScreenForVision();
      if (res && res.ok && res.dataUrl) {
        receiveCapturedScreen(res.dataUrl);
      } else if (res && res.permissionRequired) {
        showScreenPermissionModal(res.error);
      } else {
        showToast((res && res.error) || "Ekran görüntüsü alınamadı");
      }
    });
    snapBtn?.addEventListener("contextmenu", async (e) => {
      e.preventDefault();
      const api = desktopBridge();
      if (!api || !api.captureClipboardImage) return;
      const res = await api.captureClipboardImage();
      if (res && res.ok && res.dataUrl) {
        receiveCapturedScreen(res.dataUrl);
        showToast("Panodaki ekran görüntüsü Görsel AI'a aktarıldı");
      } else {
        showToast((res && res.error) || "Panoda görsel bulunamadı");
      }
    });
  }

  function syncPinState(active) {
    ctx.status.alwaysOnTop = Boolean(active);
    document.getElementById("tbPinBtn")?.classList.toggle("is-active", ctx.status.alwaysOnTop);
    const sw = document.getElementById("desktopPrefPin");
    if (sw) sw.checked = ctx.status.alwaysOnTop;
  }

  function syncMiniState(active) {
    ctx.status.miniMode = Boolean(active);
    document.documentElement.classList.toggle("desktop-mini", ctx.status.miniMode);
    document.getElementById("tbMiniBtn")?.classList.toggle("is-active", ctx.status.miniMode);
  }

  function syncMaxState(maximized) {
    ctx.status.isMaximized = Boolean(maximized);
    document.documentElement.classList.toggle("desktop-maximized", ctx.status.isMaximized);
    const maxBtn = document.getElementById("tbMaxBtn");
    if (maxBtn) {
      maxBtn.innerHTML = ctx.status.isMaximized ? ICON_RESTORE : ICON_MAX;
      maxBtn.title = ctx.status.isMaximized ? "Önceki Boyuta Geri Yükle" : "Tam Ekran Yap";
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
    if (isMac) return;
    if (document.querySelector(".aurora-resize-handle")) return;
    const edges = ["n", "s", "e", "w", "nw", "ne", "sw", "se"];
    const frag = document.createDocumentFragment();
    edges.forEach((edge) => {
      const handle = document.createElement("div");
      handle.className = `aurora-resize-handle edge-${edge}`;
      handle.setAttribute("aria-hidden", "true");
      handle.addEventListener("mousedown", (e) => {
        if (e.button !== 0) return;
        const api = desktopBridge();
        if (!api || typeof api.startResize !== "function") return;
        e.preventDefault();
        e.stopPropagation();
        document.documentElement.classList.add("is-resizing-window");
        api.startResize(edge);
      });
      frag.appendChild(handle);
    });
    document.body.appendChild(frag);
  }

  /* Window Opacity Popover */
  function mountOpacityPopover() {
    if (isMac) return;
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
        ctx.opacityOpen = true;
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
      await desktopBridge()?.setOpacity(pct);
    });

    document.addEventListener("click", (e) => {
      if (!pop.classList.contains("is-hidden") && !pop.contains(e.target) && !e.target.closest("#tbOpacityBtn")) {
        closeOpacityPopover();
      }
    });
  }

  /* Maintenance controls live in Settings. */
  function mountMaintenance() {
    const card = document.getElementById("desktopSettingsCard");
    if (!card || card.querySelector(".maintenance-row")) return;
    const row = document.createElement("div");
    row.className = "maintenance-row";
    for (const [id, label] of [["tbVisionSnapBtn","Ekranı tara"],["tbOpacityBtn","Saydamlık"],["tbMiniBtn","Mini pencere"],["tbPinBtn","Üstte tut"]]) {
      const button = document.getElementById(id);
      if (!button) continue;
      button.tabIndex=0;
      button.title=label;
      button.append(document.createTextNode(label));
      row.append(button);
    }
    card.append(row);

    document.getElementById("northAdd")?.setAttribute("aria-label","Yeni plan");
    const tbUpdBtn = document.getElementById("tbUpdate");
    if (tbUpdBtn && tbUpdBtn.dataset.updBound !== "1") {
      tbUpdBtn.dataset.updBound = "1";
      tbUpdBtn.addEventListener("click", () => {
        if (ctx.checking || ctx.isUpdating) return showToast(tbUpdBtn.title);
        if (ctx.deferredUpdateInfo?.pending) return installApprovedUpdate(ctx.deferredUpdateInfo);
        if (ctx.deferredUpdateInfo) showStartupUpdatePopup(ctx.deferredUpdateInfo);
        else checkUpdates(false);
      });
    }
    syncDeferredUpdateButton();
  }


  const LAST_TRANSFER_KEY = "aurora_transfer_v1";
  const INSTALL_SECONDS_KEY = "aurora_install_seconds_v1";
  const RESUME_STATE_KEY = "aurora_update_resume_v1";

  let dismissedUpdateVersion = "";

  // Focus alone is not a draft. Check actual edits, even on another tab.
  function restartBlocker() {
    const hasText = (...ids) => ids.some(id => document.getElementById(id)?.value.trim());
    if (document.getElementById("save-warning")) return "Kaydedilemeyen değişiklikleri kontrol et.";
    if (hasText("noteTitleInput", "noteContentInput", "noteTagsInput", "noteEditId"))
      return "Notlar’daki düzenlemeyi kaydet veya iptal et.";
    if (hasText("calItemTitle", "calItemContent", "calItemTags", "calEditId"))
      return "Takvim’deki düzenlemeyi kaydet veya iptal et.";
    if (hasText("drawerCaptureInput", "drawerTitleInput") || WorkspaceDrawer?.editingId)
      return "Çekmece’deki düzenlemeyi tamamla.";
    if (typeof AuroraAiHub !== "undefined" && (AuroraAiHub.sending || AuroraAiHub.pendingImages?.length))
      return "Aurora AI’daki işlemi tamamla.";
    const dialogs = document.querySelectorAll("dialog[open], [role=dialog][aria-modal=true]");
    if ([...dialogs].some(el => !el.closest('[hidden], [inert], .is-hidden, [aria-hidden=true]') &&
        el.getClientRects().length && getComputedStyle(el).visibility === "visible"))
      return "Açık pencereyi kapat.";
    const field = document.activeElement;
    if (document.hasFocus() && field?.matches("textarea, input:not([readonly]), [contenteditable=true]") &&
        !field.matches("#quickPlanInput, #aiHubInput") &&
        (field.isContentEditable ? field.textContent.trim() : field.value !== field.defaultValue))
      return "Açık düzenlemeyi tamamla.";
    return "";
  }

  function saveUpdateResumeState(targetVersion) {
    try {
      const activeViewEl = document.querySelector(".view.is-active");
      const activeView = activeViewEl ? activeViewEl.id.replace(/^view-/, "") : "home";
      const calEl = document.getElementById("view-calendar");
      const calendarMode = calEl?.getAttribute("data-mode") || "month";
      const selectedDate = document.querySelector("#calendarGrid .cal-day-cell.is-selected")?.getAttribute("data-date") || "";
      const aiDraft = document.getElementById("aiHubInput")?.value || "";
      const quickDraft = document.getElementById("quickPlanInput")?.value || "";
      localStorage.setItem(RESUME_STATE_KEY, JSON.stringify({
        fromVersion: ctx.status.version || "",
        toVersion: String(targetVersion || ""),
        activeView,
        calendarMode,
        selectedDate,
        aiDraft,
        quickDraft,
        savedAt: Date.now(),
      }));
      return true;
    } catch (_) {
      return false;
    }
  }

  function restoreUpdateResumeState() {
    let raw = null;
    try {
      raw = localStorage.getItem(RESUME_STATE_KEY);
      if (raw) localStorage.removeItem(RESUME_STATE_KEY);
    } catch (_) {
      return;
    }
    if (!raw) return;
    try {
      const st = JSON.parse(raw);
      if (!st || (Date.now() - Number(st.savedAt || 0)) > 30 * 60 * 1000) return;
      if (ctx.status.version && st.fromVersion === ctx.status.version) {
        // Keep the retry available in the toolbar without prompting on a failed restart.
        dismissedUpdateVersion = st.toVersion;
      } else if (st.fromVersion && st.toVersion && ctx.status.version === st.toVersion) {
        // Only count a confirmed upgrade. Ignore delayed manual launches.
        const seconds = Math.ceil((Date.now() - st.savedAt) / 1000);
        if (seconds > 0 && seconds <= 180) {
          try { localStorage.setItem(INSTALL_SECONDS_KEY, String(seconds)); } catch (_) {}
        }
      }
      setTimeout(() => {
        if (st.activeView && typeof Router !== "undefined" && typeof Router.navigate === "function") {
          Router.navigate(st.activeView);
        }
        if (st.selectedDate && typeof CalendarView !== "undefined" && typeof CalendarView.focusDate === "function") {
          CalendarView.focusDate(st.selectedDate);
        }
        if (st.calendarMode) {
          document.querySelector(`[data-cal-mode="${st.calendarMode}"]`)?.click();
        }
        if (st.aiDraft) {
          const inp = document.getElementById("aiHubInput");
          if (inp && !inp.value) inp.value = st.aiDraft;
        }
        if (st.quickDraft) {
          const qinp = document.getElementById("quickPlanInput");
          if (qinp && !qinp.value) qinp.value = st.quickDraft;
        }
        if (ctx.status.version && st.fromVersion === ctx.status.version && st.toVersion !== ctx.status.version) {
          showToast("Güncelleme tamamlanmadı. Üst çubuktan tekrar deneyebilirsin.");
        } else if (ctx.status.version && st.fromVersion && ctx.status.version !== st.fromVersion) {
          showToast("Aurora v" + ctx.status.version + " sürümüne güncellendi — kaldığın yerden devam edebilirsin.");
        }
      }, 320);
    } catch (_) {}
  }

  async function checkUpdates(background) {
    if (ctx.isUpdating || ctx.checking || ctx.deferredUpdateInfo?.pending || document.getElementById("auroraUpdateModalBackdrop")) return;
    if (background && !ctx.status.autoUpdateCheck) return;
    ctx.checking = true;
    ctx.updateUpToDate = false;
    syncDeferredUpdateButton();
    try {
      const info = await desktopBridge().checkForUpdates("");
      if (background && !ctx.status.autoUpdateCheck) return;
      if (!info?.ok || (info.hasUpdate && !info.downloadUrl)) {
        if (!background) showToast(info?.error || "Güncelleme kontrol edilemedi.");
        return;
      }
      ctx.checking = false;
      if (info.hasUpdate) {
        setDeferredUpdateBadge(info);
        if (!background || dismissedUpdateVersion !== info.latestVersion) {
          showStartupUpdatePopup(info);
        }
      } else {
        setUpToDate();
        if (!background) showToast("Güncelsiniz (v" + (info.currentVersion || ctx.status.version) + ")");
      }
    } catch {
      if (!background) showToast("Bağlantını kontrol edip tekrar dene.");
    } finally {
      ctx.checking = false;
      syncDeferredUpdateButton();
    }
  }

  function previousInstallSeconds() {
    try {
      const value = Number(localStorage.getItem(INSTALL_SECONDS_KEY));
      return Number.isInteger(value) && value > 0 && value <= 180 ? value : 0;
    } catch (_) { return 0; }
  }

  function installationPreview(bytes) {
    const size = bytes > 0 ? (bytes / 1e6).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + " MB · " : "";
    const seconds = previousInstallSeconds();
    // A browser downlink hint is often capped and may describe another network.
    // Preview only recent, completed Aurora downloads, never synthetic probes.
    let previous;
    try { previous = JSON.parse(localStorage.getItem(LAST_TRANSFER_KEY)); } catch (_) {}
    const age = Date.now() - previous?.at;
    const estimate = age >= 0 && age < 14 * 86400000 &&
      downloadEstimate(bytes, previous.rate, seconds);
    const duration = estimate ? " · " + estimate + " (önceki indirme hızına göre)" :
      " indirme başlayınca hesaplanacak.";
    return size + (estimate && !seconds ? "Tahmini indirme süresi" : "Tahmini kurulum süresi") + duration;
  }

  function syncInstallEstimate(info) {
    const el = document.getElementById("desktopInstallEstimate");
    if (!el) return;
    el.textContent = transfer?.label || (info && !info.pending ? installationPreview(info.assetSize) : "");
    el.hidden = !el.textContent;
  }

  let transfer = null;

  function updateTransferLabel() {
    if (!transfer) return;
    const { total, received, percent, rate, lastByte } = transfer;
    const eta = downloadEstimate(total - received, rate, transfer.installSeconds);
    const waiting = performance.now() - lastByte > 5000;
    const finished = percent === 100 || (total > 0 && received >= total);
    const speed = rate > 0 ? (rate < .8
      ? Math.max(1, Math.round(rate * 125)) + " KB/sn"
      : (rate / 8).toLocaleString("tr-TR", {maximumFractionDigits:1}) + " MB/sn") : "";
    const status = percent == null ? "GitHub’a bağlanılıyor…" :
      percent === 100 ? "Paket hazır, kurulum hazırlanıyor…" :
      finished ? "Paket doğrulanıyor…" :
      waiting ? "Veri bekleniyor…" :
      eta ? (transfer.installSeconds ? "Toplam yaklaşık " : "İndirmede yaklaşık ") + eta + " kaldı" :
      rate ? "İndiriliyor…" : "Hız ölçülüyor…";
    const label = [percent == null ? "" : "%" + percent, !waiting && speed, status].filter(Boolean).join(" · ");
    if (transfer.label === label) return;
    transfer.label = label;
    const el = document.getElementById("updDownloadStatus");
    if (el) el.textContent = label;
    const bar = document.getElementById("updDownloadProgress");
    if (bar && percent != null) bar.value = percent;
    syncDeferredUpdateButton();
  }

  function onUpdateProgress({ percent, received, elapsedMs } = {}) {
    if (!transfer || !Number.isInteger(percent) || percent < 0 || percent > 100 ||
        percent < transfer.percent || !Number.isFinite(received) || received < transfer.received) return;
    const now = performance.now();
    if (transfer.percent == null) transfer.started = now;
    const elapsed = Number.isFinite(elapsedMs) ? elapsedMs : now - transfer.started;
    const ms = elapsed - transfer.sampleTime;
    // First meaningful sample, then a time-weighted moving average. Include
    // the final partial window on fast links. Ignore the disk verification time.
    const last = percent === 100 || (transfer.total > 0 && received >= transfer.total);
    if (received > transfer.sampleBytes && ms > 0 && (ms >= 200 || last)) {
      const rate = (received - transfer.sampleBytes) * 8 / (ms * 1000);
      const weight = transfer.rate ? 1 - Math.exp(-ms / 1100) : 1;
      transfer.rate += weight * (rate - transfer.rate);
      transfer.sampleTime = elapsed;
      transfer.sampleBytes = received;
    }
    if (received > transfer.received || transfer.percent == null) transfer.lastByte = now;
    Object.assign(transfer, {percent, received});
    if (percent === 100 && transfer.sampleTime >= 200 && transfer.sampleBytes > 0) {
      const rate = transfer.sampleBytes * 8 / (transfer.sampleTime * 1000);
      try { localStorage.setItem(LAST_TRANSFER_KEY, JSON.stringify({rate,at:Date.now()})); } catch (_) {}
    }
    updateTransferLabel();
  }

  async function preparePackage(info, closeProgress) {
    transfer = { total: info.assetSize, installSeconds: previousInstallSeconds(), sampleTime: 0, sampleBytes: 0, received: 0, percent: null, rate: 0 };
    updateTransferLabel();
    const timer = setInterval(updateTransferLabel, 2000);
    try {
      return await desktopBridge().prepareUpdate(info.downloadUrl, info.assetName, false, true);
    } finally {
      clearInterval(timer);
      transfer = null;
      closeProgress?.();
    }
  }

  async function installApprovedUpdate(info, closeProgress) {
    if (ctx.isUpdating) return;
    ctx.isUpdating = true;
    syncDeferredUpdateButton();
    try {
      if (!info.pending) {
        const result = await preparePackage(info, closeProgress);
        if (!result?.pending) throw new Error("Güncelleme hazırlanamadı.");
        info.pending = true;
        syncDeferredUpdateButton();
      }
      // Never spin indefinitely or force-close an editor. A prepared package
      // can be resumed from the toolbar without downloading it again.
      const pause = reason => {
        info.waitReason = reason;
        showToast(reason + " Ardından üst çubuktan güncellemeye devam et.");
      };
      const blocker = restartBlocker();
      if (blocker) return pause(blocker);
      showToast("Aurora güncellenip yeniden açılacak.");
      await new Promise(resolve => setTimeout(resolve, 2500));
      let timer;
      try {
        const saved = await Promise.race([
          DataStore.whenWritesSettled().then(() => true),
          new Promise(resolve => { timer = setTimeout(() => resolve(false), 10000); }),
        ]);
        if (!saved) return pause("Kayıt işlemi henüz tamamlanmadı.");
      } finally {
        clearTimeout(timer);
      }
      const lastBlocker = restartBlocker();
      if (lastBlocker) return pause(lastBlocker);
      if (!saveUpdateResumeState(info.latestVersion)) return pause("Oturum kaydedilemedi. Taslaklarını yedekle.");
      if (!await desktopBridge().quitApp()) {
        return pause("Aurora yeniden başlatılamadı.");
      }
    } catch (error) {
      // No silent second download to a protected folder after an update failure.
      showToast(String(error?.message || error || "İndirme başarısız."));
    } finally {
      ctx.isUpdating = false;
      setDeferredUpdateBadge(info);
    }
  }

  function syncDeferredUpdateButton() {
    const info = ctx.deferredUpdateInfo;
    syncInstallEstimate(info);
    const busy = Boolean(ctx.checking || ctx.isUpdating);
    const [label, title] = ctx.checking ? ["Denetleniyor…", "Yeni sürüm aranıyor"] :
      ctx.isUpdating && info?.pending ? ["Hazırlanıyor…", "Paket doğrulandı. Aurora yeniden başlatmaya hazırlanıyor."] :
      ctx.isUpdating ? [transfer?.percent != null ? "%" + transfer.percent : "İndiriliyor…",
        "Yeni sürüm indiriliyor. " + (transfer?.label || "")] :
      info?.pending ? ["Devam et", (info.waitReason || "Güncelleme hazır.") + " Kuruluma devam etmek için tıkla."] :
      info ? ["Güncelle", "Aurora v" + info.latestVersion + " sürümünü incele"] :
      ctx.updateUpToDate ? ["Güncelsiniz", "Aurora v" + ctx.status.version + " güncel. Tekrar denetle"] :
      ["Güncelle", "Güncellemeleri denetle"];
    const btn = document.getElementById("tbUpdate");
    if (!btn) return;
    // Keep the compact button usable for status queries during a transfer.
    btn.title = title;
    btn.toggleAttribute("data-download", transfer?.percent != null);
    btn.setAttribute("aria-label", label + " · " + title);
    btn.setAttribute("aria-busy", String(busy));
    btn.classList.toggle("is-up-to-date", !busy && !!ctx.updateUpToDate);
    btn.classList.toggle("is-update-available", !busy && !!info);
    // No re-mount on repeated status broadcasts, so a busy icon never stutters.
    const icon = busy ? '<i class="inline-spinner" aria-hidden="true"></i>' :
      info ? SVG_DOWNLOAD : ctx.updateUpToDate ? SVG_CHECK : SVG_REFRESH;
    const state = busy ? "busy" : info ? "available" : ctx.updateUpToDate ? "current" : "idle";
    if (btn.dataset.updateState !== state) {
      btn.dataset.updateState = state;
      btn.innerHTML = icon + "<span></span>";
    }
    const caption = btn.querySelector("span");
    if (caption.textContent !== label) caption.textContent = label;
  }

  function setDeferredUpdateBadge(info) {
    if (info && info.ok && info.hasUpdate && info.downloadUrl) {
      ctx.deferredUpdateInfo = info;
      ctx.updateUpToDate = false;
    } else {
      ctx.deferredUpdateInfo = null;
    }
    syncDeferredUpdateButton();
  }

  function setUpToDate() {
    ctx.deferredUpdateInfo = null;
    ctx.updateUpToDate = true;
    syncDeferredUpdateButton();
  }

  function updateStatusBar() {
    const toggle = document.getElementById("desktopPrefLite");
    if (toggle) toggle.checked = Boolean(window.AuroraPerf?.forceLite);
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

    txt.textContent = `${when} · ${next.title}`;
    btn.classList.remove("is-hidden", "is-urgent", "is-soon");
    if (st === "urgent") btn.classList.add("is-urgent");
    else if (st === "soon") btn.classList.add("is-soon");
    btn.onclick = (e) => {
      e.stopPropagation();
      if (typeof CalendarView !== "undefined") CalendarView.focusDate(next.date);
      if (typeof Router !== "undefined") Router.navigate("calendar");
    };
  }


  /* Smart Clipboard Floating Banner */
  let _clipDismissTimer = null;

  function onSmartClipboard(text) {
    if (!text || !ctx.status.clipboardWatch) return;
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
        showToast(`Panodan eklendi: ${DateUtils.formatFriendlyTurkish(targetDate)}${d.time ? " · " + d.time : ""}`);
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
        const api = desktopBridge();
        if (!api || !api.exportFile) return;

        e.preventDefault();
        e.stopImmediatePropagation();
        const kind = icsBtn ? "ics" : "json";
        const res = await api.exportFile(kind);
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
        <span class="settings-label">Masaüstü ve AuroraKasa</span>
        <span class="settings-hint">Planların, notların ve yedeklerin bilgisayarındaki AuroraKasa klasöründe saklanır.</span>
      </div>

      <div class="desktop-vault-path" id="desktopVaultPathText">AuroraKasa konumu yükleniyor…</div>

      <div class="desktop-toggle-list">
        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>${isMac ? "macOS Oturum Açılışında Başlat" : "Windows ile Otomatik Başlat"}</strong>
            <small>Oturum açtığında Aurora’yı başlat.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefAutoStart" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>${isMac ? "Kapatınca Menü Çubuğuna Küçült" : "Kapatınca Sistem Tepsisine Küçült"}</strong>
            <small>Pencereyi kapattığında hatırlatmalar çalışmaya devam eder.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefTray" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Arka planda enerji tasarrufu</strong>
            <small>Başka bir uygulamaya geçtiğinde animasyonları duraklat.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefEcoSleep" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Panodan plan öner</strong>
            <small>Kopyaladığın metinde tarih, saat veya toplantı bağlantısı varsa plan eklemeyi öner.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefClip" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Masaüstü Bildirimleri</strong>
            <small>Yaklaşan etkinliklerden 15 dakika önce ve tam saatinde sesli ${isMac ? "macOS" : "Windows"} bildirimi gönderir.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefNotify" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Her Zaman Üstte Tut</strong>
            <small>Aurora’yı diğer pencerelerin üzerinde göster.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefPin" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Otomatik Günlük Yedekleme</strong>
            <small>Son yedi günlük yedeği AuroraKasa içindeki Yedekler klasöründe tut.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefBackup" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Cam görünüm</strong>
            <small>Arka planı menü ve kartların arkasında göster. Yüksek karşıtlıkta yüzeyler mat kalır.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefGlass" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>
        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Güncellemeleri otomatik denetle</strong>
            <small>Yeni sürüm çıktığında değişiklikleri göster. İndirme ve kurulum sen onaylayınca başlar.</small>
            <small id="desktopInstallEstimate" hidden></small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefAutoUpdate" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>

        <label class="desktop-toggle-row">
          <span class="desktop-toggle-info">
            <strong>Efektlerde tasarruf</strong>
            <small>Kar yoğunluğunu ve ışık efektlerinin çözünürlüğünü azaltır. Kapalıyken Aurora cihazına göre ayarlar.</small>
          </span>
          <span class="desktop-switch">
            <input type="checkbox" id="desktopPrefLite" />
            <span class="desktop-switch-slider"></span>
          </span>
        </label>
      </div>

      <div class="backup-actions-row">
        <button type="button" class="btn-soft" id="desktopOpenVaultBtn">${SVG_FOLDER}<span>AuroraKasa'yı Aç</span></button>
        <button type="button" class="btn-soft" id="desktopSyncVaultBtn">${SVG_REFRESH}<span>Kasayı Eşitle (.md)</span></button>
        <button type="button" class="btn-soft" id="desktopBackupNowBtn">Şimdi Yedekle</button>
        <button type="button" class="btn-soft" id="desktopTestNotifyBtn">Bildirimi Test Et</button>
      </div>


      <div class="desktop-hotkeys-strip">
        <div class="desktop-hk-pill"><kbd>${isMac ? "⌘ + ⌥ + A" : "Ctrl + Alt + A"}</kbd><span>Aurora Göster / Gizle</span></div>
        <div class="desktop-hk-pill"><kbd>${isMac ? "⌘ + ⌥ + N" : "Ctrl + Alt + N"}</kbd><span>Anında Hızlı Plan</span></div>
        <div class="desktop-hk-pill"><kbd>${isMac ? "⌘ + ⌥ + D" : "Ctrl + Alt + D"}</kbd><span>Çekmeceyi Aç</span></div>
        <div class="desktop-hk-pill"><kbd>${isMac ? "⌘ + ⌥ + S" : "Ctrl + Alt + S"}</kbd><span>Ekran Tara → Görsel AI</span></div>
      </div>

      <div class="desktop-danger-row">
        <div class="desktop-toggle-info">
          <strong class="desktop-danger-title">Aurora’yı kaldır</strong>
          <small id="desktopUninstallHint">${isMac
            ? "Onayladığında Aurora kapanır ve bu uygulama Çöp Sepeti’ne taşınır. Planların, notların, yedeklerin ve Anahtar Zinciri’ndeki API anahtarın korunur."
            : "Windows’ta Yüklü uygulamalar açıldığında Aurora’yı seç. Kasan ve yedeklerin korunur."}</small>
        </div>
        <button type="button" class="btn-soft" id="desktopUninstallBtn" aria-describedby="desktopUninstallHint">Kaldır…</button>
      </div>
      <div class="desktop-danger-row">
        <div class="desktop-toggle-info">
          <strong class="desktop-danger-title">Uygulamadan Çık</strong>
          <small>Aurora’yı ve arka plandaki hatırlatmaları kapat.</small>
        </div>
        <button type="button" class="btn-danger-solid" id="desktopQuitAppBtn">Uygulamadan Çık</button>
      </div>
    `;

    const seasonInfo = stack.querySelector(".settings-season-info");
    if (seasonInfo) stack.insertBefore(card, seasonInfo);
    else stack.appendChild(card);

    const glass = card.querySelector("#desktopPrefGlass");
    glass.checked = document.documentElement.dataset.glass !== "off";
    glass.addEventListener("change", () => {
      setAuroraGlass(glass.checked);
      try { localStorage.setItem("auroraGlass", glass.checked ? "on" : "off"); }
      catch { showToast("Görünüm bu oturum için değiştirildi."); }
    });

    const bindPref = (elId, key, labelOn, labelOff) => {
      document.getElementById(elId)?.addEventListener("change", async (e) => {
        const api = desktopBridge();
        if (!api) return;
        const want = Boolean(e.target.checked);
        const res = await api.setDesktopPref(key, want);
        if (res && typeof res.value === "boolean") {
          e.target.checked = res.value;
          ctx.status[key] = res.value;
          if (key === "autoUpdateCheck") {
            if (res.value && !ctx.deferredUpdateInfo?.pending) {
              setDeferredUpdateBadge(null);
              checkUpdates(true);
            }
          }
          if (key === "alwaysOnTop") syncPinState(res.value);
          updateStatusBar();
          showToast(res.value ? labelOn : labelOff);
        }
      });
    };

    bindPref("desktopPrefAutoStart", "autoStart", isMac ? "Oturum açılışında başlatma açıldı" : "Windows ile başlatma açıldı", isMac ? "Oturum açılışında başlatma kapatıldı" : "Windows ile başlatma kapatıldı");
    bindPref("desktopPrefTray", "closeToTray", isMac ? "Menü çubuğuna küçültme açıldı" : "Sistem tepsisine küçültme açıldı", "Kapatınca tamamen çıkılacak");
    bindPref("desktopPrefEcoSleep", "ecoSleepOnBlur", "Arka plan uyku modu açıldı", "Arka plan uyku modu kapatıldı");
    bindPref("desktopPrefClip", "clipboardWatch", "Akıllı pano takibi açıldı", "Akıllı pano takibi kapatıldı");
    bindPref("desktopPrefNotify", "notifyEnabled", "Masaüstü bildirimleri açıldı", "Masaüstü bildirimleri kapatıldı");
    bindPref("desktopPrefPin", "alwaysOnTop", "Pencere üstte sabitlendi", "Üstte tutma kapatıldı");
    bindPref("desktopPrefBackup", "autoBackup", "Otomatik günlük yedekleme açıldı", "Otomatik günlük yedekleme kapatıldı");
    bindPref("desktopPrefAutoUpdate", "autoUpdateCheck", "Otomatik denetim açık", "Otomatik denetim kapalı");

    card.querySelector("#desktopPrefLite").addEventListener("change", (event) => {
      window.AuroraPerf.setForcedLite(event.target.checked);
    });

    document.getElementById("desktopOpenVaultBtn")?.addEventListener("click", () => {
      desktopBridge()?.openVaultFolder();
    });

    document.getElementById("desktopSyncVaultBtn")?.addEventListener("click", async () => {
      const res = await desktopBridge()?.syncVaultNow();
      if (res && res.ok) {
        if (typeof DataStore !== "undefined") await DataStore.syncFromServer();
        await WorkspaceDrawer.fetchItems();
        showToast(`Kasa eşitlendi: ${res.exported} dışa, ${res.imported} yeni, ${res.updatedFromVault} güncel`);
      } else {
        showToast((res && res.error) || "Kasa eşitlenemedi");
      }
    });

    document.getElementById("desktopBackupNowBtn")?.addEventListener("click", async () => {
      const res = await desktopBridge()?.backupNow();
      if (res && res.ok) showToast(`Yedek oluşturuldu: ${res.filename}`);
      else showToast((res && res.error) || "Yedek oluşturulamadı");
    });

    document.getElementById("desktopTestNotifyBtn")?.addEventListener("click", async () => {
      const toggle = document.getElementById("desktopPrefNotify");
      if (toggle && !toggle.checked) {
        return showToast("Önce Masaüstü Bildirimleri seçeneğini aç.");
      }
      try {
        const ok = await desktopBridge()?.sendNotification("Aurora Bildirim Testi", "Bu, Aurora’dan bir deneme bildirimi.");
        const isMac = document.documentElement.classList.contains("platform-macos");
        showToast(ok ? (isMac ? "Bildirim macOS’a iletildi. Ses veya başlık yoksa Bildirimler → Aurora ve Odak ayarlarını kontrol et." : "Test bildirimi gönderildi.") : (isMac ? "Bildirim gönderilemedi; Sistem Ayarları → Bildirimler → Aurora ve Odak modunu kontrol et." : "Bildirim gönderilemedi; Windows bildirim/Odaklanma Yardımı ayarlarını kontrol et."));
      } catch (err) {
        showToast("Bildirim hatası: " + String(err?.message || err));
      }
    });

    document.getElementById("desktopUninstallBtn")?.addEventListener("click", async (e) => {
      if (ctx.isUpdating) return showToast("Önce güncellemenin tamamlanmasını bekle.");
      const button = e.currentTarget;
      button.disabled = true;
      try {
        await DataStore.whenWritesSettled();
        await desktopBridge().uninstallApp();
      } catch (err) {
        showToast(String(err?.message || err || "Kaldırma başlatılamadı."));
      } finally {
        button.disabled = false;
      }
    });
    document.getElementById("desktopQuitAppBtn")?.addEventListener("click", () => {
      desktopBridge()?.quitApp();
    });

  }

  function applyStatusToUi(st) {
    if (!st || typeof st !== "object") return;
    ctx.status = { ...ctx.status, ...st };
    syncPinState(ctx.status.alwaysOnTop);
    syncMiniState(ctx.status.miniMode);
    syncMaxState(ctx.status.isMaximized);

    const setCheck = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.checked = Boolean(val);
    };
    setCheck("desktopPrefAutoStart", ctx.status.autoStart);
    setCheck("desktopPrefTray", ctx.status.closeToTray);
    setCheck("desktopPrefEcoSleep", ctx.status.ecoSleepOnBlur);
    setCheck("desktopPrefClip", ctx.status.clipboardWatch);
    setCheck("desktopPrefNotify", ctx.status.notifyEnabled);
    setCheck("desktopPrefPin", ctx.status.alwaysOnTop);
    setCheck("desktopPrefBackup", ctx.status.autoBackup);
    setCheck("desktopPrefAutoUpdate", ctx.status.autoUpdateCheck);
    syncInstallEstimate(ctx.deferredUpdateInfo);

    const vaultText = document.getElementById("desktopVaultPathText");
    if (vaultText && ctx.status.vaultDir) {
      vaultText.textContent = `AuroraKasa konumu · ${ctx.status.vaultDir}`;
    }

    const formattedVer = ctx.status.version ? `v${String(ctx.status.version).replace(/^v/i, "")}` : "";
    const tbVer = document.getElementById("tbAppVersion");
    if (tbVer && formattedVer) tbVer.textContent = formattedVer;

    const slider = document.getElementById("tbOpacitySlider");
    const valEl = document.getElementById("tbOpacityVal");
    const op = Number(ctx.status.opacity) || 100;
    if (slider) slider.value = String(op);
    if (valEl) valEl.textContent = `%${op}`;
    document.getElementById("tbOpacityBtn")?.classList.toggle("is-active", op < 100);

    if (ctx.status.upToDateOnBoot && !ctx.bootUpdateApplied) {
      ctx.bootUpdateApplied = true;
      if (!ctx.deferredUpdateInfo && !ctx.isUpdating && !ctx.checking) setUpToDate();
    }
    WorkspaceDrawer.renderPins();
    FocusStudio.render();
    updateStatusBar();
  }

  /* DWM Theme Sync, Global Shortcuts & Sleep Listeners */
  function observeThemeForDwm() {
    const sync = () => {
      const theme = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
      const system = document.documentElement.dataset.themeChoice === "system";
      desktopBridge()?.setTitlebarTheme(system && /Macintosh/.test(navigator.userAgent) ? "system" : theme);
    };
    const obs = new MutationObserver(sync);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-theme-choice"] });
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
      if (ctx.status.ecoSleepOnBlur) setSleepState(true);
    });
    window.addEventListener("focus", () => {
      setSleepState(false);
      clearStuckNavTitles();
    });
    document.addEventListener("visibilitychange", () => {
      setSleepState(document.hidden || (ctx.status.ecoSleepOnBlur && !document.hasFocus()));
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


  function showScreenPermissionModal(message) {
    document.getElementById("auroraScreenPermBackdrop")?.remove();
    const backdrop = document.createElement("div");
    backdrop.id = "auroraScreenPermBackdrop";
    backdrop.className = "aurora-update-modal-backdrop";
    backdrop.innerHTML = `
      <div class="aurora-update-modal" role="dialog" aria-modal="true" aria-labelledby="permModalTitle">
        <div class="upd-modal-head">
          <div class="upd-modal-title-wrap">
            <span class="upd-modal-pill">macOS Gizlilik İzni</span>
            <h3 id="permModalTitle">Ekran Kaydı İzni Gerekli</h3>
          </div>
          <button type="button" class="icon-action-btn" id="permModalCloseBtn" title="Kapat" aria-label="Kapat">${SVG_CLOSE}</button>
        </div>
        <p class="upd-modal-desc">${esc(message || "Ekran tarama özelliğinin çalışması için macOS Ekran Kaydı izni gerekiyor.")}</p>
        <ol class="aurora-perm-steps">
          <li><strong>Sistem Ayarları → Gizlilik ve Güvenlik → Ekran Kaydı</strong> ekranını aç.</li>
          <li>Listeden <strong>Aurora</strong> uygulamasını etkinleştir.</li>
          <li>Değişikliğin geçerli olması için Aurora'yı kapatıp yeniden aç.</li>
        </ol>
        <p class="upd-modal-desc">Bu sürümde yayıncı imzası yok. Aurora’yı kapat. ${isMac ? "Uygulamalar klasöründeki Aurora’yı yeni kopyayla değiştir." : "Kurulum sırasında mevcut AuroraKasa klasörünü seç."}</p>
        <div class="upd-modal-actions">
          <button type="button" class="btn-soft" id="permModalLaterBtn">Kapat</button>
          <button type="button" class="btn-primary" id="permModalOpenBtn">Sistem Ayarlarını Aç</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const closeModal = () => backdrop.remove();
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) closeModal(); });
    document.getElementById("permModalCloseBtn")?.addEventListener("click", closeModal);
    document.getElementById("permModalLaterBtn")?.addEventListener("click", closeModal);
    document.getElementById("permModalOpenBtn")?.addEventListener("click", async () => {
      await desktopBridge()?.openScreenPermissionSettings();
      showToast("macOS Gizlilik ve Güvenlik ekranı açıldı");
    });
  }

  function localizeMacShortcutLabels() {
    if (!isMac) return;
    document.querySelectorAll("#shortcutsCard kbd, #homeCmdTriggerBtn kbd, .vision-paste-hint kbd").forEach((el) => {
      const txt = el.textContent || "";
      el.textContent = txt
        .replace(/\bCtrl\s*\+\s*K\b/g, "⌘ + K")
        .replace(/\bCtrl\+K\b/g, "⌘K")
        .replace(/\bCtrl\s*\+\s*V\b/g, "⌘ + V")
        .replace(/\bCtrl\b/g, "⌘")
        .replace(/\bAlt\s*\+\s*/g, "⌥ + ");
    });
  }

  window.AuroraDesktop = {
    onGlobalQuickCapture,
    onGlobalOpenDrawer,
    openDrawerItem,
    receiveCapturedScreen,
    showScreenPermissionModal,
    onUpdateProgress,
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
        if (!ctx.pointerMovedAfterReveal) {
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
    ctx.pointerMovedAfterReveal = false;
    requestAnimationFrame(() => {
      document.documentElement.classList.remove("aurora-booting");
      clearStuckNavTitles();
      if (document.activeElement && document.activeElement !== document.body && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
      }
      requestAnimationFrame(() => {
        const api = desktopBridge();
        if (api && typeof api.notifyAppReady === "function") {
          api.notifyAppReady();
        }
        try {
          window.__TAURI__?.event?.listen?.("aurora:reminder", (ev) => {
            const body = ev?.payload?.body;
            if (body) showToast("Hatırlatma · " + body, 5200);
          });
        } catch (_) {}
        setTimeout(() => {
          const onFirstRealMove = () => {
            ctx.pointerMovedAfterReveal = true;
            window.removeEventListener("pointermove", onFirstRealMove, true);
          };
          window.addEventListener("pointermove", onFirstRealMove, { capture: true, passive: true });
        }, 420);
      });
    });
  }

  function showStartupUpdatePopup(info) {
    if (ctx.isUpdating || !info || !info.ok || !info.hasUpdate || !info.downloadUrl) return;
    if (document.getElementById("auroraUpdateModalBackdrop")) return;
    const date = formatUpdateDateTr(info);
    const releaseUrl = /^\d+\.\d+\.\d+$/.test(info.latestVersion)
      ? "https://github.com/kurucaberk/aurora/releases/tag/v" + info.latestVersion
      : "https://github.com/kurucaberk/aurora/releases";
    const current = info.currentVersion || ctx.status.version;
    const dialog = document.createElement("dialog");
    dialog.id = "auroraUpdateModalBackdrop";
    dialog.className = "aurora-update-modal-backdrop";
    dialog.setAttribute("aria-labelledby", "updModalTitle");
    dialog.setAttribute("aria-describedby", "updDownloadStatus updModalDesc");
    dialog.innerHTML = `
      <div class="aurora-update-modal">
        <div class="upd-modal-head">
          <div class="upd-modal-title-wrap">
            <span class="upd-modal-pill">Yeni sürüm</span>
            <h3 id="updModalTitle">Aurora v${esc(info.latestVersion)} hazır</h3>
          </div>
          <button type="button" class="icon-action-btn" id="updModalCloseBtn" aria-label="Kapat">${SVG_CLOSE}</button>
        </div>
        <p class="upd-modal-meta">${current ? "Mevcut sürüm v" + esc(current) : ""}${date ? " · " + esc(date) : ""}</p>
        <div class="desktop-update-notes">Hata düzeltmeleri ve iyileştirmeler. Daha fazla detay için <a id="updModalGithubBtn" href="${releaseUrl}">v${esc(info.latestVersion)} sürüm notlarına bak</a>.</div>
        <div id="updDownloadStatus" aria-live="off">${esc(installationPreview(info.assetSize))}</div>
        <progress id="updDownloadProgress" aria-describedby="updDownloadStatus" max="100" aria-label="Güncelleme indiriliyor" hidden></progress>
        <p class="upd-modal-desc" id="updModalDesc">İndirme ve doğrulama bitince Aurora yeniden açılır. Paket yayıncı imzası taşımıyor.</p>
        <div class="upd-modal-actions">
          <button type="button" class="btn-soft" id="updModalLaterBtn" autofocus>Daha sonra</button>
          <button type="button" class="btn-primary" id="updModalInstallBtn">${SVG_DOWNLOAD}<span>Şimdi güncelle</span></button>
        </div>
      </div>
    `;
    setDeferredUpdateBadge(info);
    const close = () => {
      if (dialog.open) dialog.close();
      dialog.remove();
    };
    const defer = () => {
      dismissedUpdateVersion = info.latestVersion;
      close();
    };
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      defer();
    });
    dialog.addEventListener("click", event => {
      if (event.target === dialog) defer();
    });
    dialog.querySelector("#updModalCloseBtn").onclick = defer;
    dialog.querySelector("#updModalLaterBtn").onclick = defer;
    dialog.querySelector("#updModalGithubBtn").addEventListener("click", async event => {
      event.preventDefault();
      if (!await desktopBridge()?.openExternalUrl(releaseUrl)) showToast("Sürüm sayfası açılamadı.");
    });
    dialog.querySelector("#updModalInstallBtn").onclick = () => {
      if (!dialog.open || ctx.isUpdating) return;
      dialog.querySelector("#updModalInstallBtn").hidden = true;
      dialog.querySelector("#updModalLaterBtn").textContent = "Arka plana al";
      dialog.querySelector("#updDownloadProgress").hidden = false;
      document.dispatchEvent(new Event("aurora:dialog-open"));
      dialog.querySelector("#updModalLaterBtn").focus({preventScroll:true});
      installApprovedUpdate(info, close);
    };
    document.body.appendChild(dialog);
    dialog.showModal();
  }

  function scheduleStartupUpdateCheck() {
    if (window.__auroraAutoUpdateChecked) return;
    window.__auroraAutoUpdateChecked = true;
    setTimeout(() => {
      if (!ctx.updateUpToDate) checkUpdates(true);
    }, 2200);
    setInterval(() => {
      checkUpdates(true);
    }, 6 * 60 * 60 * 1000);
  }

  async function syncInitialStatus() {
    const api = desktopBridge();
    if (!api || ctx.apiReady) return;
    ctx.apiReady = true;
    try {
      const st = await api.getDesktopStatus();
      applyStatusToUi(st);
      observeThemeForDwm();
    } catch (_) {
    } finally {
      revealWindowPainted();
      restoreUpdateResumeState();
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

    safeStep("FocusStudio", () => FocusStudio.mount());
    safeStep("WorkspaceDrawer", () => WorkspaceDrawer.mount());
    safeStep("NativeExports", interceptNativeExports);
    safeStep("SettingsCard", mountDesktopSettingsCard);
    safeStep("Maintenance", mountMaintenance);
    safeStep("Shortcuts", bindDesktopShortcuts);
    safeStep("MacLabels", localizeMacShortcutLabels);
    safeStep("ViewHistory", () => ViewHistory.hookRouter());
    safeStep("NextEventPill", updateNextEventPill);
    safeStep("StatusUpdate", updateStatusBar);
    safeStep("TooltipGuard", guardNativeTooltips);
    safeStep("HoverShortcuts", () => {
      const qp = document.getElementById("quickPlanInput");
      if (qp && !qp.title) qp.title = isMac ? "Hızlı Plan Ekle (⌘⌥N)" : "Hızlı Plan Ekle (Ctrl+Alt+N)";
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
      if (ctx.isSleeping || document.hidden) return;
      updateNextEventPill();
    }, 30000);

    if (typeof AuroraApi !== "undefined" && AuroraApi.desktop) {
      AuroraApi.desktop.onReady(syncInitialStatus);
    }
  }

  if (document.readyState === "complete") {
    init();
  } else {
    document.addEventListener("DOMContentLoaded", () => setTimeout(init, 0), { once: true });
  }

  ctx.applyStatusToUi = applyStatusToUi;
  ctx.updateStatusBar = updateStatusBar;
  ctx.updateNextEventPill = updateNextEventPill;
  ctx.receiveCapturedScreen = receiveCapturedScreen;
})();
