const AiProfileManager = {
  verified: false,
  hasKey: false,
  ambientEnabled: true,

  init() {
    this.mountSidebarAndPanel();
    const st = DataStore.getUserSettings();
    this.hasKey = Boolean(st.hasApiKey || (st.nvidiaApiKey || "").trim());
    this.verified = Boolean(st.aiKeyVerified && this.hasKey);
    this.ambientEnabled = st.aiAmbientEnabled !== false;
    this.syncVisibility();
    this.renderForm();
    this.mountNotePolishButton();
    this.syncStatusFromServer();
  },

  mountSidebarAndPanel() {
    // Mount sidebar entry for AI Personalization
    const navContainer =
      document.querySelector(".sidebar .nav-list") ||
      document.querySelector(".sidebar nav") ||
      document.querySelector(".sidebar");
    if (navContainer && !$("navAiProfileBtn")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "navAiProfileBtn";
      btn.className = "nav-item is-hidden";
      btn.dataset.view = "ai-profile";
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", "false");
      btn.title = "AI Kişiselleştirme";
      btn.innerHTML = `
        <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z"></path>
          <path d="M5 19l1-2.5L8.5 15.5 6 14.5 5 12l-1 2.5-2.5 1 2.5 1L5 19z"></path>
        </svg>
        <span class="nav-label">AI Profil</span>
      `;
      const settingsNav = navContainer.querySelector('.nav-item[data-view="settings"]');
      if (settingsNav) navContainer.insertBefore(btn, settingsNav);
      else navContainer.appendChild(btn);

      btn.addEventListener("click", () => Router.navigate("ai-profile"));
    }

    // Mount AI Personalization view container
    const mainEl = document.querySelector(".main-content");
    if (mainEl && !$("view-ai-profile")) {
      const sec = document.createElement("section");
      sec.className = "view";
      sec.id = "view-ai-profile";
      sec.dataset.viewPanel = "ai-profile";
      sec.setAttribute("aria-label", "AI Kişiselleştirme");
      sec.innerHTML = `
        <div class="view-container">
          <header class="view-header">
            <div>
              <h1 class="view-title">AI Kişiselleştirme</h1>
              <p class="view-subtitle">Yanıtların dilini ve otomatik önerileri ayarla.</p>
            </div>
          </header>

          <div class="ai-profile-stack">
            <div class="settings-card">
              <div class="settings-row-header">
                <span class="settings-label">Kişisel Talimatlar</span>
                <span class="settings-hint">Yanıt tercihlerini yaz. Bir rutin tanımlamak için ayrı bir satıra “Her salı 18.30 45 dk Koşu” yazabilirsin.</span>
              </div>
              <textarea
                id="aiPersonalInstrInput" aria-label="Kişisel talimatlar"
                class="field-input"
                rows="4"
                maxlength="500"
                style="resize:vertical;min-height:98px;line-height:1.52;"
                placeholder="Örn: Kısa ve net cevap ver. Sınav dönemlerinde öncelikleri sıkı tut. Sabah 09:00-12:00 arası odak blokları öner."
              ></textarea>
              <div class="ai-instr-toolbar">
                <div class="ai-instr-toolbar-left">
                  <button type="button" class="ai-optimize-btn" id="aiOptimizePromptBtn" title="Talimatını daha anlaşılır hale getir">
                    ${AURORA_ICONS.sparkle}<span>Talimat Düzenle</span>
                  </button>
                  <button type="button" class="ai-undo-btn is-hidden" id="aiUndoPromptBtn" title="Önceki talimat metnine geri dön">
                    ${AURORA_ICONS.undo}<span>Geri Al</span>
                  </button>
                </div>
                <span id="aiInstrCharCount" style="font-size:11.5px;color:var(--muted);">0 / 500</span>
              </div>
              <div style="margin-top:8px;font-size:11.5px;color:var(--muted);">Hızlı ekle:</div>
              <div class="ai-preset-chips" id="aiInstrPresets">
                <button type="button" class="ai-preset-chip" data-preset="Yanıtları kısa, doğrudan ve özlü tut.">Kısa ve öz yanıt</button>
                <button type="button" class="ai-preset-chip" data-preset="Sınav ve teslim tarihlerinde önceliği yüksek tut.">Sınav odaklı</button>
                <button type="button" class="ai-preset-chip" data-preset="Sabah saatlerine yoğun işleri, akşama hafif işleri öner.">Sabah yoğun, akşam hafif</button>
                <button type="button" class="ai-preset-chip" data-preset="Samimi, destekleyici ve pratik bir dille konuş.">Samimi ton</button>
                <button type="button" class="ai-preset-chip" data-preset="Gereksiz hatırlatma yapma, sadece kritik çakışmaları söyle.">Sadece kritik uyarı</button>
              </div>
            </div>

            <div class="settings-card">
              <div class="settings-row-header">
                <span class="settings-label">İletişim Tarzı</span>
                <span class="settings-hint">Aurora AI sana nasıl yanıt versin?</span>
              </div>
              <div class="ai-tone-grid" id="aiToneSelector" role="radiogroup" aria-label="İletişim Tarzı">
                <button type="button" class="ai-tone-card is-selected" data-ai-tone="balanced" role="radio" aria-checked="true">
                  <span class="ai-tone-card-top">
                    <span class="ai-tone-card-title">${AURORA_ICONS.scale}<span>Dengeli</span></span>
                    <span class="ai-tone-card-check">${ICON_CHECK}</span>
                  </span>
                  <span class="ai-tone-card-sub">Doğal, akıcı ve dengeli</span>
                </button>
                <button type="button" class="ai-tone-card" data-ai-tone="concise" role="radio" aria-checked="false">
                  <span class="ai-tone-card-top">
                    <span class="ai-tone-card-title">${AURORA_ICONS.bolt}<span>Kısa & Net</span></span>
                    <span class="ai-tone-card-check">${ICON_CHECK}</span>
                  </span>
                  <span class="ai-tone-card-sub">Doğrudan özlü cümleler</span>
                </button>
                <button type="button" class="ai-tone-card" data-ai-tone="motivating" role="radio" aria-checked="false">
                  <span class="ai-tone-card-top">
                    <span class="ai-tone-card-title">${AURORA_ICONS.sparkle}<span>Motive Edici</span></span>
                    <span class="ai-tone-card-check">${ICON_CHECK}</span>
                  </span>
                  <span class="ai-tone-card-sub">Sıcak ve harekete geçirici</span>
                </button>
                <button type="button" class="ai-tone-card" data-ai-tone="formal" role="radio" aria-checked="false">
                  <span class="ai-tone-card-top">
                    <span class="ai-tone-card-title">${AURORA_ICONS.briefcase}<span>Resmi</span></span>
                    <span class="ai-tone-card-check">${ICON_CHECK}</span>
                  </span>
                  <span class="ai-tone-card-sub">Ciddi ve düzenli üslup</span>
                </button>
              </div>
            </div>

            <div class="ai-save-bar">
              <span class="ai-save-bar-hint">Seçimin tüm sohbetlerde ve önerilerde geçerli olur.</span>
              <button type="button" class="btn-primary" id="aiProfileSaveBtn" style="padding:9px 22px;white-space:nowrap;">Kaydet</button>
            </div>

            <div class="settings-card">
              <div class="settings-row-header">
                <span class="settings-label">Otomatik AI Özellikleri</span>
                <span class="settings-hint">Değişikliklerin otomatik kaydedilir.</span>
              </div>
              <div class="desktop-toggle-list">
                <label class="desktop-toggle-row">
                  <span class="desktop-toggle-info">
                    <strong>Aktif Sekme İncelemeleri</strong>
                    <small>Takvim, Notlar ve Tatil sekmelerinde planlarını inceleyip kısa yorumlar sunar.</small>
                  </span>
                  <span class="desktop-switch">
                    <input type="checkbox" id="aiAmbientEnabledToggle" checked />
                    <span class="desktop-switch-slider"></span>
                  </span>
                </label>

                <div class="desktop-toggle-row">
                  <span class="desktop-toggle-info">
                    <strong>Otomatik Takvim & Not Etiketleyici</strong>
                    <small>Yeni planlara kısa başlık, etiket ve öncelik önerir.</small>
                  </span>
                  <div class="ai-row-controls">
                    <button type="button" class="ai-inline-action-btn" id="aiOrganizeNowBtn" title="Mevcut kayıtların eksik etiket ve kısa başlıklarını şimdi tamamla">Eksikleri Tara</button>
                    <label class="desktop-switch" aria-label="Otomatik Takvim ve Not Etiketleyici">
                      <input type="checkbox" id="aiAutoOrganizeToggle" checked />
                      <span class="desktop-switch-slider"></span>
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
      mainEl.appendChild(sec);
      this.bindPanelEvents();
    }

    Router.refreshElements();
  },

  mountNotePolishButton() {
    const submitBtn = $("noteSubmitBtn");
    if (!submitBtn || $("noteAiPolishBtn")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "noteAiPolishBtn";
    btn.className = "note-ai-polish-btn is-hidden";
    btn.title = "Notu yapay zekâ ile düzenle, özetle ve tarih/etiket öner";
    btn.innerHTML = `${AURORA_ICONS.sparkle}<span>AI ile Düzenle</span>`;
    submitBtn.insertAdjacentElement("beforebegin", btn);

    btn.addEventListener("click", async () => {
      const titleEl = $("noteTitleInput");
      const contentEl = $("noteContentInput");
      const dateEl = $("noteDateInput");
      const timeEl = $("noteTimeInput");
      const tagsEl = $("noteTagsInput");
      const prioEl = $("notePriorityInput");
      const title = (titleEl?.value || "").trim();
      const content = (contentEl?.value || "").trim();
      if (!title && !content) {
        Toast.show("Önce bir başlık veya not metni yaz");
        titleEl?.focus();
        return;
      }
      const origHtml = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `<span class="inline-spinner"></span>Düzenleniyor...`;
      try {
        const d = await ClassicTasks.ai("polish",{ mode: "note", title, content });
        if (!d || !d.ok || !d.item) {
          Toast.show((d && d.error) || "Not düzenlenemedi");
          return;
        }
        const it = d.item;
        if (titleEl && it.title) titleEl.value = it.title;
        if (contentEl && it.content) contentEl.value = it.content;
        if (dateEl && it.date && !dateEl.value) dateEl.value = it.date;
        if (timeEl && it.time && !timeEl.value) timeEl.value = it.time;
        if (tagsEl && Array.isArray(it.tags) && it.tags.length && !tagsEl.value.trim()) {
          tagsEl.value = it.tags.join(", ");
        }
        if (prioEl && it.priority > 0 && Number(prioEl.value || 0) === 0) {
          prioEl.value = String(it.priority);
        }
        if (typeof NotesView !== "undefined") NotesView.updatePreview();
        Toast.show("Not AI ile düzenlendi — kontrol edip kaydedebilirsin");
      } catch (_) {
        if(_===ClassicTasks.cancelled)return;
        Toast.show("Not düzenlenirken bağlantı hatası");
      } finally {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      }
    });
  },

  bindPanelEvents() {
    const ta = $("aiPersonalInstrInput");
    const counter = $("aiInstrCharCount");
    const optBtn = $("aiOptimizePromptBtn");
    const undoBtn = $("aiUndoPromptBtn");
    const updateCounter = () => {
      if (counter && ta) counter.textContent = `${ta.value.length} / 500`;
    };
    ta?.addEventListener("input", updateCounter);

    optBtn?.addEventListener("click", async () => {
      if (!ta || optBtn.disabled) return;
      const rawText = ta.value.trim();
      if (!rawText) {
        Toast.show("Önce düzenlenecek kısa bir talimat yaz");
        ta.focus();
        return;
      }
      const activeToneBtn = document.querySelector("#aiToneSelector .is-selected");
      const tone = activeToneBtn?.dataset.aiTone || "balanced";
      const origHtml = optBtn.innerHTML;
      optBtn.disabled = true;
      optBtn.innerHTML = `<span class="inline-spinner"></span>Düzenleniyor...`;
      try {
        const d = await ClassicTasks.ai("optimizePrompt",{ instructions: rawText, tone });
        if (!d || !d.ok || !d.optimized) {
          Toast.show((d && d.error) || "Talimat düzenlenemedi");
          return;
        }
        if (ta.value.trim() !== rawText) return Toast.show("Yeni yazdığın talimatı korudum.");
        this._prevInstrDraft = rawText;
        ta.value = d.optimized.slice(0, 500);
        updateCounter();
        undoBtn?.classList.remove("is-hidden");
        Toast.show("Talimatın düzenlendi. Uygulamak için Kaydet’e bas.");
      } catch (_) {
        if(_===ClassicTasks.cancelled)return;
        Toast.show("Talimat düzenlenirken bağlantı hatası");
      } finally {
        optBtn.disabled = false;
        optBtn.innerHTML = origHtml;
      }
    });

    undoBtn?.addEventListener("click", () => {
      if (!ta || typeof this._prevInstrDraft !== "string") return;
      ta.value = this._prevInstrDraft;
      AuroraFeedback.restore(ta);
      this._prevInstrDraft = null;
      updateCounter();
      undoBtn.classList.add("is-hidden");
      Toast.show("Önceki talimat metnine geri dönüldü");
    });

    document.querySelectorAll("#aiInstrPresets .ai-preset-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        if (!ta) return;
        const snippet = chip.dataset.preset || "";
        if (!snippet || ta.value.includes(snippet)) return;
        const next = ta.value.trim() ? `${ta.value.trim()} ${snippet}` : snippet;
        ta.value = next.slice(0, 500);
        updateCounter();
        ta.focus();
      });
    });

    const tones = [...document.querySelectorAll("#aiToneSelector [data-ai-tone]")];
    const sample = document.createElement("p");
    sample.id = "aiToneSample";
    sample.setAttribute("role", "status");
    $("aiToneSelector")?.after(sample);
    tones.forEach((btn, index) => {
      btn.addEventListener("click", () => this.selectTone(btn.dataset.aiTone));
      btn.addEventListener("keydown", e => {
        const next = {ArrowDown:index+1, ArrowRight:index+1, ArrowUp:index-1, ArrowLeft:index-1, Home:0, End:tones.length-1}[e.key];
        if (next === undefined) return;
        e.preventDefault();
        const target = tones[(next + tones.length) % tones.length];
        target.focus();
        target.click();
      });
    });
    for (const [id, key, label] of [
      ["aiAmbientEnabledToggle", "aiAmbientEnabled", "Sekme özetleri"],
      ["aiAutoOrganizeToggle", "aiAutoOrganize", "Otomatik düzenleme"]
    ]) {
      $(id)?.addEventListener("change", async ({target}) => {
        const enabled = target.checked;
        target.disabled = true;
        const saved = await this.savePreferences({ [key]: enabled });
        target.disabled = false;
        if (!saved) { target.checked = !enabled; return; }
        if (key === "aiAmbientEnabled") {
          this.ambientEnabled = enabled;
          if (enabled) AmbientAiManager.refresh(false);
          else AmbientAiManager.clearAll();
        }
        Toast.show(label + (enabled ? " açıldı" : " kapatıldı"));
      });
    }

    $("aiProfileSaveBtn")?.addEventListener("click", async () => {
      const instr = ($("aiPersonalInstrInput")?.value || "").trim().slice(0, 500);
      const activeToneBtn = document.querySelector("#aiToneSelector .is-selected");
      const tone = activeToneBtn?.dataset.aiTone || "balanced";
      const ambEn = Boolean($("aiAmbientEnabledToggle")?.checked);
      const button = $("aiProfileSaveBtn");
      if (button.disabled) return;
      button.disabled = true;
      const saved = await this.savePreferences({ aiPersonalInstructions: instr, aiTone: tone });
      button.disabled = false;
      if (!saved) return;
      this.ambientEnabled = ambEn;
      $("aiUndoPromptBtn")?.classList.add("is-hidden");
      this._prevInstrDraft = null;
      Toast.show("AI kişiselleştirme ayarları kaydedildi");
      if (ambEn) AmbientAiManager.refresh(true);
      else AmbientAiManager.clearAll();
    });

    $("aiOrganizeNowBtn")?.addEventListener("click", async () => {
      const btn = $("aiOrganizeNowBtn");
      if (!btn || btn.disabled) return;
      const origTxt = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Taranıyor...";
      try {
        const d = await AuroraApi.ai.organize();
        await DataStore.syncFromServer();
        Toast.show(d.updated ? `${d.updated} kaydın eksik etiket/başlığı tamamlandı` : "Tüm kayıtların zaten düzenli görünüyor");
      } catch (_) {
        Toast.show("Tarama tamamlanamadı");
      } finally {
        btn.disabled = false;
        btn.textContent = origTxt;
      }
    });
  },

  async savePreferences(patch) {
    const previous = {...DataStore.getUserSettings()};
    try {
      const result = await DataStore.updateUserSettings(patch, { immediate: true });
      if (result && !result.error && result.ok !== false) return true;
    } catch {}
    const st = DataStore.getUserSettings();
    for (const [key, value] of Object.entries(patch)) {
      if (st[key] === value) st[key] = previous[key];
    }
    this._savedInstructions = previous.aiPersonalInstructions || "";
    this._savedTone = previous.aiTone || "balanced";
    Toast.show("Kaydedilemedi. Bağlantını kontrol edip tekrar dene.");
    return false;
  },

  selectTone(tone) {
    const examples = {
      balanced: "Sunum için 20 dakikan var. Önce ana fikri yaz, sonra slaytları sırala.",
      concise: "20 dakika · Ana fikri yaz, slaytları sırala.",
      motivating: "İlk adımı birlikte atalım! Ana fikrini tek cümleyle yazmaya ne dersin?",
      formal: "Sunum için 20 dakika ayırmanızı ve ana fikirle başlamanızı öneririm."
    };
    if (!Object.hasOwn(examples, tone)) tone = "balanced";
    document.querySelectorAll("#aiToneSelector [data-ai-tone]").forEach(b => {
      const selected = b.dataset.aiTone === tone;
      b.classList.toggle("is-selected", selected);
      b.setAttribute("aria-checked", String(selected));
      b.tabIndex = selected ? 0 : -1;
    });
    if ($("aiToneSample")) $("aiToneSample").textContent = "Örnek yanıt · " + examples[tone];
  },

  renderForm() {
    const st = DataStore.getUserSettings();
    const ta = $("aiPersonalInstrInput");
    if (!ta) return;
    // Server status checks and automatic toggles must not discard an unsaved draft.
    const instructions = st.aiPersonalInstructions || "";
    const tone = st.aiTone || "balanced";
    if (this._savedInstructions !== instructions && document.activeElement !== ta) {
      this._savedInstructions = instructions;
      ta.value = instructions;
      const counter = $("aiInstrCharCount");
      if (counter) counter.textContent = `${ta.value.length} / 500`;
    }
    if (this._savedTone !== tone) {
      this._savedTone = tone;
      this.selectTone(tone);
    }
    const autoEl = $("aiAutoOrganizeToggle");
    if (autoEl) autoEl.checked = st.aiAutoOrganize !== false;
    const ambEl = $("aiAmbientEnabledToggle");
    if (ambEl) ambEl.checked = st.aiAmbientEnabled !== false;
  },

  syncVisibility() {
    const navBtn = $("navAiProfileBtn");
    const shouldShow = Boolean(this.hasKey && this.verified);
    if (navBtn && navBtn.dataset.mergedIntoHub !== "1") {
      navBtn.classList.toggle("is-hidden", !shouldShow);
    }
    const notePolishBtn = $("noteAiPolishBtn");
    if (notePolishBtn) {
      notePolishBtn.classList.toggle("is-hidden", !this.hasKey);
    }
    if (!shouldShow && Router.currentView === "ai-profile") {
      Router.navigate("home");
    }
    window.dispatchEvent(new CustomEvent("aurora:aistatus", { detail: { hasKey: this.hasKey, verified: this.verified } }));
  },

  async syncStatusFromServer() {
    try {
      const d = await AuroraApi.ai.getStatus();
      if (!d || !d.ok) return;
      const becameReady = (!this.verified && Boolean(d.verified));
      this.hasKey = Boolean(d.hasKey);
      this.verified = Boolean(d.verified);
      this.ambientEnabled = d.aiAmbientEnabled !== false;
      this.syncVisibility();
      this.renderForm();
      if (becameReady && this.ambientEnabled && AmbientAiManager.mode !== "ai") {
        AmbientAiManager.refresh(false);
      }
    } catch (_) {}
  },
};

window.AuroraAi = {
  isActive: () => Boolean(AiProfileManager.hasKey),
  isVerified: () => Boolean(AiProfileManager.hasKey && AiProfileManager.verified),
};


const AmbientAiManager = {
  mode: "local",
  insights: {},
  _debounceTimer: null,
  _retryTimer: null,
  _retryCount: 0,
  _inFlight: false,
  _lastPeriod: "",

  _getPeriod(now = new Date()) {
    const h = now.getHours();
    if (h < 6) return "gece";
    if (h < 12) return "sabah";
    if (h < 14) return "ogle";
    if (h < 18) return "ogleden_sonra";
    if (h < 22) return "aksam";
    return "gece";
  },

  _stripLeadingClock(text) {
    let s = String(text || "").trim();
    if (!s) return "";
    s = s.replace(
      /^(?:bugün|bugun|şu\s*an|su\s*an)?\s*(?:saat\s*)?(?:[01]?\d|2[0-3])[:.][0-5]\d(?:'?(?:d[ae]|t[ae]))?\s*[,;:\-–—]?\s*/i,
      ""
    ).trim();
    s = s.replace(/^(?:bugün|bugun)\s*[,;:\-–—]\s*/i, "").trim();
    if (s.length > 1 && /^[A-ZÇĞİÖŞÜ]/.test(s) && !/^[A-ZÇĞİÖŞÜ]{2}/.test(s) && !s.startsWith("'") && !s.startsWith('"')) {
      s = s.charAt(0).toLocaleLowerCase("tr-TR") + s.slice(1);
    }
    return s;
  },

  updateLiveClock(now = new Date()) {
    const hhmm = `${DateUtils.pad(now.getHours())}:${DateUtils.pad(now.getMinutes())}`;
    const clockSpan = $("calLiveInsightClock");
    if (clockSpan && clockSpan.textContent !== hhmm) {
      clockSpan.textContent = hhmm;
    }
    const period = this._getPeriod(now);
    if (this._lastPeriod && this._lastPeriod !== period) {
      this._lastPeriod = period;
      if (typeof AiProfileManager === "undefined" || AiProfileManager.ambientEnabled) {
        this.refresh(false);
      }
    } else if (!this._lastPeriod) {
      this._lastPeriod = period;
    }
  },

  init() {
    this._lastPeriod = this._getPeriod(new Date());
    this.refresh(false);
  },

  scheduleRefresh() {
    if (!AiProfileManager.ambientEnabled) return;
    clearTimeout(this._debounceTimer);
    this._debounceTimer = setTimeout(() => this.refresh(false), 18000);
  },

  clearAll() {
    clearTimeout(this._retryTimer);
    this.mode = "off";
    this.insights = {};
    document.querySelectorAll(".aurora-ambient-bar").forEach((el) => el.remove());
  },

  async refresh(force = false) {
    if (this._inFlight) return;
    this._inFlight = true;
    clearTimeout(this._retryTimer);
    document.querySelectorAll(".aurora-ambient-bar").forEach((el) => el.classList.add("is-loading"));
    try {
      const d = await AuroraApi.ai.getAmbient(force);
      if (!AiProfileManager.ambientEnabled || (d && d.disabled)) {
        this.mode = "off";
        this.clearAll();
        return;
      }
      if (d && d.ok && d.insights) {
        this.mode = d.mode || "local";
        this.insights = d.insights;
        this.renderAll();
        if (this.mode === "ai") {
          this._retryCount = 0;
          if (!AiProfileManager.verified) {
            AiProfileManager.syncStatusFromServer();
          }
        } else if (AiProfileManager.hasKey && d.rateLimited && this._retryCount < 1) {
          this._retryCount += 1;
          this._retryTimer = setTimeout(() => this.refresh(false), 60000);
        }
      }
    } catch (_) {
    } finally {
      this._inFlight = false;
      document.querySelectorAll(".aurora-ambient-bar").forEach((el) => el.classList.remove("is-loading"));
    }
  },

  _mountBar(viewId, tabKey, opts = {}) {
    if (this.mode === "off" || !AiProfileManager.ambientEnabled) return;
    const viewEl = $(viewId);
    if (!viewEl) return;
    const container = viewEl.querySelector(".view-container") || viewEl;
    const hasHtml = typeof opts.htmlOverride === "string" && opts.htmlOverride.length > 0;
    const text = typeof opts.textOverride === "string"
      ? opts.textOverride
      : ((this.insights && this.insights[tabKey]) || "");
    let bar = container.querySelector(`.aurora-ambient-bar[data-ambient-tab="${tabKey}"]`);
    if (!hasHtml && !text) {
      if (bar) bar.remove();
      return;
    }
    const isAi = typeof opts.isAiStyle === "boolean" ? opts.isAiStyle : (this.mode === "ai");
    const pillLabel = opts.pillLabel || (isAi ? "AI İnceleme" : "Akıllı Özet");
    const bodyHtml = hasHtml ? opts.htmlOverride : escapeHtml(text);
    const nextSig = `${isAi ? "1" : "0"}|${pillLabel}|${bodyHtml}`;

    let isNew = false;
    if (!bar) {
      isNew = true;
      bar = document.createElement("div");
      bar.className = "aurora-ambient-bar";
      bar.dataset.ambientTab = tabKey;
      bar.innerHTML = `
        <div class="aurora-ambient-left">
          <span class="aurora-ambient-pill">${AURORA_ICONS.sparkle}<span class="aurora-ambient-pill-label"></span></span>
          <span class="aurora-ambient-text"></span>
        </div>
        <button type="button" class="aurora-ambient-refresh" title="Yorumu yenile" aria-label="Yorumu yenile">${ICON_REFRESH}</button>
      `;
      bar.querySelector(".aurora-ambient-refresh")?.addEventListener("click", async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        if (tabKey === "calendar" && typeof CalendarView !== "undefined" && CalendarView.viewMode === "timeline") {
          await Promise.all([this.refresh(true), CalendarView.refreshSmartSchedule(true)]);
        } else {
          await this.refresh(true);
        }
        btn.disabled = false;
      });
      const header = container.querySelector(".view-header");
      if (header) header.insertAdjacentElement("afterend", bar);
      else container.prepend(bar);
    }

    const left = bar.querySelector(".aurora-ambient-left");
    const sig = nextSig.replace(/(id="calLiveInsightClock">)\d\d:\d\d/, "$1");
    if (bar._pendingSig === sig) return;
    clearTimeout(bar._summaryTimer);
    bar._pendingSig = sig;
    bar._fade?.cancel();
    if (bar.dataset.lastRenderSig === sig) return;
    const commit = () => {
      if (!bar.isConnected || bar._pendingSig !== sig) return;
      bar.dataset.lastRenderSig = sig;
      bar.classList.toggle("is-ai",isAi);
      left.querySelector(".aurora-ambient-pill-label").textContent = pillLabel;
      const body = left.querySelector(".aurora-ambient-text");
      body.innerHTML = bodyHtml;
      AiNavigation.link(body, tabKey === "calendar" ? CalendarView.selectedDate : undefined);
    };
    if (isNew || !left.animate || !viewEl.classList.contains("is-active") ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) {
      commit();
      return;
    }
    // Local and server schedules often arrive in the same frame. Only show the latest one.
    bar._summaryTimer = setTimeout(() => {
      if (!bar.isConnected) return;
      const fade = left.animate([{opacity:1},{opacity:0}],{duration:125,fill:"forwards"});
      bar._fade = fade;
      fade.onfinish = () => {
        if (bar._fade !== fade || bar._pendingSig !== sig) return;
        commit();
        fade.cancel();
        bar._fade = left.animate([{opacity:0,transform:"translateY(3px)"},{opacity:1,transform:"none"}],
          {duration:245,easing:"ease-out"});
      };
    },105);
  },

  renderCalendarBar() {
    const isAi = this.mode === "ai";
    if (typeof CalendarView !== "undefined" && CalendarView.viewMode === "week") {
      this._mountBar("view-calendar", "calendar", {
        textOverride:"Günün planlarını görmek için bir tarih seç. Saat çakışmalarını günlük akışta düzenleyebilirsin.",
        pillLabel:"Hafta", isAiStyle:false,
      });
      return;
    }
    const isTimeline = typeof CalendarView !== "undefined" && CalendarView.viewMode === "timeline";
    if (!isTimeline) {
      this._mountBar("view-calendar", "calendar", {
        pillLabel: isAi ? "Aylık İnceleme" : "Aylık Özet",
        isAiStyle: isAi,
      });
      return;
    }
    const selDate = CalendarView.selectedDate;
    const now = new Date();
    const todayStr = DateUtils.toLocalDateStr(now);
    const isToday = selDate === todayStr;

    // Guarantee synchronous data for the active date so switching days never flashes another day's insight
    const schedData = (CalendarView._lastScheduleData && CalendarView._lastScheduleData.date === selDate)
      ? CalendarView._lastScheduleData
      : CalendarView.computeLocalDaySchedule(selDate);
    const schedInsight = schedData?.dayInsight || "";
    const clientCtx = CalendarView.getClientDayContext(selDate);
    const hasConflicts = Boolean(schedData && Array.isArray(schedData.conflicts) && schedData.conflicts.length);
    const hasTimedBlocks = Boolean(schedData && Array.isArray(schedData.blocks) && schedData.blocks.some((b) => !b.completed));

    const aiDayInsight = (this.insights && this.insights.calendarDay) || "";
    const isCalmHoliday = Boolean(clientCtx.holiday && !clientCtx.exams.length && !hasConflicts && !hasTimedBlocks);
    const useAiToday = Boolean(isToday && isAi && aiDayInsight && !clientCtx.exams.length && !isCalmHoliday && !hasConflicts);
    const next = !hasConflicts && schedData?.nextEvent;
    if (next) {
      const labels = isAi ? this.insights?.eventKinds : null;
      const classified = Array.isArray(labels) && labels.some(row => row?.title === next.title && row.kind !== "other");
      this._mountBar("view-calendar", "calendar", {
        textOverride: CalendarView.nextEventSummary(next, labels),
        pillLabel: classified ? "Günlük İnceleme" : "Günlük Özet",
        isAiStyle: classified,
      });
      return;
    }
    const rawText = useAiToday ? aiDayInsight : schedInsight;

    const pillLabel = useAiToday ? "Günlük İnceleme" : "Günlük Özet";
    if (isToday && rawText) {
      const liveClock = `${DateUtils.pad(now.getHours())}:${DateUtils.pad(now.getMinutes())}`;
      const body = this._stripLeadingClock(rawText);
      this._mountBar("view-calendar", "calendar", {
        htmlOverride: `Bugün <span id="calLiveInsightClock">${liveClock}</span>, ${escapeHtml(body)}`,
        pillLabel,
        isAiStyle: useAiToday,
      });
      return;
    }

    this._mountBar("view-calendar", "calendar", {
      textOverride: rawText,
      pillLabel,
      isAiStyle: false,
    });
  },

  renderAll() {
    if (this.mode === "off") return;
    const view = Router.currentView;
    if (view === "calendar") this.renderCalendarBar();
    if (view === "notes" || view === "holidays") this._mountBar("view-" + view, view);
  },
};

// ==========================================================================
// Unified Aurora AI Hub (Chat, Sessions, Vision & Personalization Drawer)
// ==========================================================================

// A week is a calendar interval in local time, not "today + seven days".
// Resolve explicit marking requests before a model can collapse them to one date.
const WeekPlan = {
  // Only interpret direct user instructions. Never pass a model action into this path.
  annual(message, text, pending) {
    const kind = /\bdogum gun/.test(text) ? "birthday" :
      /\byil ?donum/.test(text) ? "anniversary" :
      /\b(?:her yil|her sene|yillik hatirlat)/.test(text) ? "reminder" : "";
    const follow = (!kind || pending?.kind === kind) && pending?.op === "annualPrompt" &&
      /^(?:birthday|anniversary|reminder)$/.test(pending.kind);
    if (!kind && !follow) return null;
    const type = kind || pending.kind;
    const draft = follow ? pending : {};
    const allDay = /\b(?:tum gun(?:de)?|butun gun|saat onemli degil|saatsiz)\b/.test(text);
    if (/\b(?:sil|kaldir|iptal|vazgec|degistir|goster|yapma|hatirlatma|kaydetme|eklemeyelim|istemem|ve|ya da)\b/.test(text) ||
        (!allDay && /\bdegil\b/.test(text))) return {};
    const command = text.match(/(?:^|\s)(?:ekle|eklesene|kaydet|olustur|hatirlat|(?:eklemek|kaydetmek|olusturmak) istiyorum)(?=\s|$)/);
    if (!command && !follow) return {calendarPlan:{op:"annualPrompt",kind:type}};
    if (follow && !kind && command) return null;
    const raw = message.trim().replace(/[.!]+$/, "").trim();
    const tail = command ? raw.slice(command.index + command[0].length).trim() : "";
    let body = (raw.slice(0,command?.index ?? raw.length)+" "+tail).trim()
      .replace(/(?:saat [öo]nemli de[ğg]il|(?:t[üu]m|b[üu]t[üu]n) g[üu]n(?:de)?(?: de)?(?: olur)?|saatsiz)/giu," ")
      .replace(/\s+(?:diye|ad[ıi]yla)$/iu,"").trim();
    const now = new Date();
    const today = DateUtils.toLocalDateStr(now);
    body = body.replace(/^(?:dün|düne|dun|dune)(?:\s+tarihine)?(?=\s|$)/iu,
      DateUtils.toLocalDateStr(DateUtils.addDays(now,-1)));
    const leap = /\b29 subat\b(?!\s+\d{4})/.test(DateTimeParser.normalize(body));
    if (leap) body = body.replace(/29 [şs]ubat/iu, "29 Şubat 2000");
    const d = DateTimeParser.extract(body);
    const startDate = d.date || draft.startDate || "";
    const time = allDay ? "" : d.time || draft.time || "";
    const untimed = allDay || (!time && draft.allDay === true);
    let title = d.cleanText.replace(/(?:^|\s)(?:her y[ıi]l|her sene|takvime|takvimime|y[ıi]ll[ıi]k hat[ıi]rlat[ıi]c[ıi])(?=\s|$)/giu," ")
      .replace(/y[ıi]l\s*d[öo]n[üu]m[üu]m[üu]z[üu]$/iu,"yıl dönümümüz")
      .replace(/do[ğg]um g[üu]n[üu]n[üu]$/iu,"doğum günü")
      .replace(/y[ıi]l\s*d[öo]n[üu]m[üu]n[üu]$/iu,"yıl dönümü")
      .replace(/\s+/g," ").trim();
    if ((d.date || d.time) && d.cleanText === body) title = "";
    if (tail) title = title.replace(/^(?:bir\s+)?(?:y[ıi]l\s*d[öo]n[üu]m[üu]|do[ğg]um g[üu]n[üu])\s+/iu,"");
    if (/^(?:bir )?(?:yil ?donumu|dogum gunu)$/.test(DateTimeParser.normalize(title))) title = "";
    if (!title) title = draft.title || "";
    if (follow && !command && !d.date && !d.time && !allDay && (!draft.startDate || draft.title)) return null;
    if (title.length>160 || /\d{1,2}[:./]\d{1,2}|\bsaat\b/.test(title) ||
        DateTimeParser.extract(title).date || DateTimeParser.extract(title).time) {
      return {calendarPlan:{op:"annualPrompt",kind:type}};
    }
    const yearlessLeap = d.date ? leap : draft.yearlessLeap === true;
    if (!startDate || !title || (!time && !untimed && (tail || draft.askTime))) {
      return {calendarPlan:{op:"annualPrompt",kind:type,title,startDate,time,allDay:untimed,yearlessLeap,
        askTime:Boolean(startDate && title && !time && !untimed)}};
    }
    const clock = untimed ? "" : time || "09:00";
    const source = Annual.source(type,startDate);
    const date = Annual.next({date:startDate,source,time:clock},today,
      clock ? DateUtils.pad(now.getHours())+":"+DateUtils.pad(now.getMinutes()) : "");
    return {calendarPlan:{op:"annual",kind:type,date,time:clock,title,allDay:untimed,
      startDate:yearlessLeap ? date : startDate,leap:source.endsWith(":leap")}};
  },

  command(message, pending) {
    const text = DateTimeParser.normalize(message).trim().replace(/[.!]+$/, "").trim();
    // Help must reach the conversational router before calendar shortcuts.
    if (/\b(?:nedir|nasil|ne ise yarar|ne demek|anlatir misin|ornek verir misin)\b/.test(text)) return {};
    if (/^otomasyon(?:lar(?:im|imi|i)?)?(?:\s|$)/.test(text) && !window.__AURORA_DEMO_ADAPTER__) {
      return {calendarPlan:{op:"automation"}};
    }
    if (/[?;\n]/.test(message) || /\b(?:belki|eger|ornek|sadece|oner|ekleme|silme|kaldirma|istemiyorum|veya)\b/.test(text)) return {};
    if (/^(?:lutfen )?(?:(?:hepsini|tumunu|bunlari|onlari|son eklediklerini|son ekledigini|son islemi|bunu|onu) )?(?:kaldir|sil|geri al)(?: lutfen)?$/.test(text)) {
      return {undoLast:true};
    }
    if (/^(?:bugunku|yarinki) .+ eklesene$/.test(text) || /^(?:bugun(?:ku)?|yarin(?:ki)?) (?:.+ )?rutinimi (?:uygun saate )?ekle$/.test(text)) {
      return {calendarPlan:{op:"routine"}};
    }
    const annual = this.annual(message,text,pending);
    if (annual) return annual;
    const week = this.suggest(message);
    if (week) return {calendarPlan:week};
    if (!/\b(?:ekle|kaydet|olustur)$/.test(text) || /\b(?:ve|sil|kaldir|iptal|not|haric|disinda|tekrarla|her|haftalik|suresince|kadar)\b/.test(text)) return {};
    const source = message.trim().replace(/\s+(?:ekle|kaydet|oluştur|olustur)[.!]*$/iu, "")
      .replace(/\b(?:takvime|takvimime)\s+/giu, "");
    const d = DateTimeParser.extract(source);
    const title = d.cleanText?.trim();
    if (!title || title.length>160 || !d.date || !d.time || d.dateSpans?.length>1 || d.timeSpans?.length>1 ||
        +new Date(d.date+"T"+d.time) <= Date.now()) return {};
    return {calendarPlan:{op:"addEvent",title,date:d.date,time:d.time}};
  },

  suggest(message, today = new Date()) {
    if (message.includes("?")) return null;
    const text = DateTimeParser.normalize(message).replace(/[^\w]+/g, " ").trim();
    if (!/\b(?:isaret(?:le|ler|leyebilir)?|ekle|ekler|kaydet|koy|belirt|boya|ata|ayir|olustur|tanimla)\b/.test(text)) return null;
    if (/\b(?:sil|kaldir|iptal|haric|disinda|yalnizca|sadece|saat|bugun|yarin|hafta (?:sonu|ici)|isaretleme|ekleme)\b|\d/.test(text)) return null;
    if (/\b(?:pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar)\w*\b/.test(text)) return null;
    const ref = text.match(/\b(gelecek|onumuzdeki|bir sonraki|sonraki|obur|diger|bu) hafta(?:m|mi|ma|yi|ya|nin|ki)?\b/);
    const later = /\b(?:haftaya degil (?:de )?(?:obur|diger) hafta|iki hafta sonra(?:ki)?)\b/.test(text);
    if (!ref && !later && !/\bhaftaya\b/.test(text)) return null;
    const themes = [
      [/\bfinal(?:ler)?\b/,"Final"], [/\bvize(?:ler)?\b/,"Vize"],
      [/\bbutunleme\b/,"Bütünleme"], [/\bsinav(?:lar)?\b/,"Sınav"],
      [/\btatil\b/,"Tatil"], [/\bizin\b/,"İzin"], [/\bstaj\b/,"Staj"],
      [/\bproje\b/,"Proje"], [/\bcalisma\b/,"Çalışma"]
    ];
    const matches = themes.filter(([pattern]) => pattern.test(text));
    if (!matches.length || !/\bhaftasi\w*\b|\b(?:tum|butun|o|tam) haftayi\b|\bhafta boyunca\b/.test(text)) return null;
    const weeks = later ? 2 : ref?.[1]==="bu" ? 0 : 1;
    const monday = DateUtils.addDays(today, weeks*7 - (today.getDay()+6)%7);
    return {
      op:"addWeek", title:matches[0][1]+" haftası",
      date:DateUtils.toLocalDateStr(monday), endDate:DateUtils.toLocalDateStr(DateUtils.addDays(monday,6))
    };
  },

  dates(plan) {
    if (plan?.op!=="addWeek" || typeof plan.title!=="string" || !plan.title.trim() ||
        plan.title.length>100 || plan.time || typeof plan.date!=="string") return null;
    const start = DateUtils.parseLocalDate(plan.date);
    if (start?.getDay()!==1) return null;
    const days = Array.from({length:7},(_,i)=>DateUtils.toLocalDateStr(DateUtils.addDays(start,i)));
    return days[6]===plan.endDate ? days : null;
  },

  savedButton(plan) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ai-hub-act-btn";
    btn.dataset.saved = "true";
    const format = value => value.split("-").reverse().join(".");
    const week = plan.op === "savedWeek" || plan.op === "savedAutomation";
    if (week) btn.dataset.weekStart = plan.date;
    btn.textContent = "Takvimde aç · "+format(plan.date)+(week ? " – "+format(plan.endDate) : " "+(plan.time || "Tüm gün"));
    btn.onclick = () => {
      CalendarView.focusDate(plan.date);
      Router.navigate("calendar");
    };
    return btn;
  },

  button(plan) {
    if (!this.dates(plan)) return null;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ai-hub-act-btn";
    btn.dataset.weekStart = plan.date;
    const range = DateUtils.formatAiDates(plan.date)+" – "+DateUtils.formatAiDates(plan.endDate);
    const label = plan.title+" · "+range+" · 7 günü işaretle";
    btn.textContent = label;
    btn.addEventListener("click", async () => {
      if (btn.disabled) return;
      if (btn.dataset.saved) {
        CalendarView.focusDate(plan.date);
        Router.navigate("calendar");
        return;
      }
      btn.disabled = true;
      try {
        const saved = await DataStore.createWeek(plan);
        if (!saved) {
          Toast.show("Hafta kaydedilemedi. Tekrar dene.");
          return;
        }
        btn.dataset.saved = "true";
        btn.textContent = "Takvimde aç · "+range;
        Toast.show(saved.length ? plan.title+" için 7 gün işaretlendi." : "Bu hafta zaten işaretli.");
      } finally {
        btn.disabled = false;
      }
    });
    return btn;
  },
};

const AuroraAiHub = {
  sessions: [],
  activeSessionId: "",
  draftTitle: "",
  titleEdit: null,
  messages: [],
  pendingImages: [],
  historyOpen: true,
  settingsOpen: false,
  sending: false,
  searchQuery: "",

  init() {
    this.mountSidebarAndView();
  },

  mountSidebarAndView() {
    const navContainer =
      document.querySelector(".sidebar .nav-list") ||
      document.querySelector(".sidebar nav") ||
      document.querySelector(".sidebar");

    if (navContainer) {
      // Consolidate Vision and AI Profile tabs into Aurora AI on desktop
      navContainer.querySelectorAll('.nav-item[data-view="vision"], #navAiProfileBtn').forEach((el) => {
        el.classList.add("is-hidden");
        el.dataset.mergedIntoHub = "1";
      });

      if (!$("navAuroraAiBtn")) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.id = "navAuroraAiBtn";
        btn.className = "nav-item";
        btn.dataset.view = "aurora-ai";
        btn.setAttribute("role", "tab");
        btn.setAttribute("aria-selected", "false");
        btn.title = "Aurora AI (Alt+5)";
        btn.innerHTML = `
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3Q11 12 19 13Q11 14 10 22Q9 14 1 13Q9 12 10 3ZM19 1v7M16 4.5h6"/></svg>
          <span class="nav-label nav-label-stacked">Aurora AI</span>
        `;
        const settingsNav = navContainer.querySelector('.nav-item[data-view="settings"]');
        if (settingsNav) navContainer.insertBefore(btn, settingsNav);
        else navContainer.appendChild(btn);
        btn.addEventListener("click", () => Router.navigate("aurora-ai"));
      }
    }

    const mainEl = document.querySelector(".main-content");
    if (mainEl && !$("view-aurora-ai")) {
      const sec = document.createElement("section");
      sec.className = "view";
      sec.id = "view-aurora-ai";
      sec.dataset.viewPanel = "aurora-ai";
      sec.setAttribute("aria-label", "Aurora AI");
      sec.innerHTML = `
        <div class="ai-hub-shell">
          <button class="history-scrim" id="aiHistoryScrim" type="button" aria-label="Geçmişi kapat" hidden tabindex="-1"></button>
          <aside class="ai-hub-sidebar" id="aiHubSidebar" aria-label="Sohbet geçmişi">
            <button type="button" id="aiHistoryClose">Sohbete dön <span aria-hidden="true">×</span></button>
            <div class="ai-hub-sb-top">
              <button type="button" class="ai-hub-new-btn" id="aiHubNewChatBtn">
                ${AURORA_ICONS.plus}<span>Yeni Sohbet</span>
              </button>
              <div class="ai-hub-search-wrap">
                <input type="text" id="aiHubSearchInput" aria-label="Sohbetlerde ara" class="ai-hub-search-input" placeholder="Başlık, grup veya mesaj ara" />
              </div>
            </div>
            <div id="aiHistoryTools" aria-label="Sohbet yönetimi" role="group"></div>
            <div class="ai-hub-session-list" id="aiHubSessionList"></div>
          </aside>

          <div class="ai-hub-main">
            <header class="ai-hub-topbar">
              <div class="ai-hub-topbar-left">
                <button type="button" class="icon-action-btn" id="aiHubToggleSbBtn" aria-controls="aiHubSidebar" title="Sohbet geçmişini göster / gizle" aria-label="Geçmişi aç/kapat">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="9" y1="3" x2="9" y2="21"></line></svg>
                </button>
                <div class="ai-title-slot">
                  <button type="button" id="aiTitleTrigger" class="ai-hub-chat-title" title="Sohbeti yeniden adlandır" aria-labelledby="aiHubChatTitle aiTitleAction">
                    <span id="aiHubChatTitle">Yeni Sohbet</span><span hidden id="aiTitleAction">Sohbeti yeniden adlandır</span>
                  </button>
                  <span id="aiTitleMeasure" aria-hidden="true" hidden></span>
                  <input id="aiTitleInput" aria-label="Sohbet adı" type="text" autocomplete="off" maxlength="80" enterkeyhint="done" hidden>
                </div>
              </div>
              <div class="ai-hub-topbar-right">
                <button type="button" class="ai-hub-prefs-btn" id="aiHubOpenPrefsBtn" title="AI Kişiselleştirme ve Talimatlar">
                  ${AURORA_ICONS.sliders}<span>Kişiselleştir</span>
                </button>
              </div>
            </header>

            <div class="ai-hub-stage" id="aiHubStage" tabindex="0" role="region" aria-label="Sohbet akışı">
              <div class="ai-hub-welcome" id="aiHubWelcome">
                <div class="ai-hub-context-pill is-hidden" id="aiHubContextPill">
                  <span class="ai-hub-context-dot"></span>
                  <span id="aiHubContextText"></span>
                </div>
                <h2>Bugün neyi kolaylaştıralım?</h2>
                <p>Bir plan yapalım, Aurora’yı keşfedelim ya da biraz sohbet edelim.</p>
                <div class="ai-hub-starters" id="aiHubSuggestions" role="group" aria-label="Soru önerileri">
                  <button type="button" class="ai-hub-starter-chip" data-starter-img="1">${AURORA_ICONS.image}<span>Bilet tara</span></button>
                </div>
                <button type="button" class="ai-suggestion-refresh" id="aiRefreshSuggestions" aria-controls="aiHubSuggestions">${ICON_REFRESH} Farklı öneriler</button>
                <span id="aiSuggestionStatus" role="status" class="ai-suggestion-status"></span>
              </div>
              <div class="ai-hub-messages is-hidden" id="aiHubMessages" role="log" aria-label="Sohbet" aria-relevant="additions"></div>
            </div>

            <div class="ai-hub-composer-wrap" id="aiHubDropArea">
              <button type="button" id="aiJumpReply" hidden>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v16M5 13l7 7 7-7"/></svg>
                Son yanıta git
              </button>
              <div class="ai-hub-img-strip is-hidden" id="aiHubImgStrip"></div>
              <form class="ai-hub-composer" id="aiHubForm">
                <input type="file" id="aiHubFileInput" accept="image/*" multiple class="is-hidden" />
                <button type="button" class="ai-hub-attach-btn" id="aiHubAttachBtn" aria-label="Görsel ekle" title="Görsel ekle (en fazla 5 görsel — bilet, ders programı, not)">${AURORA_ICONS.plus}</button>
                <textarea id="aiHubInput" aria-label="Aurora’ya mesaj yaz" class="ai-hub-input" rows="1" placeholder="Mesajını yaz…"></textarea>
                <button type="submit" class="btn-primary ai-hub-send-btn" id="aiHubSendBtn">Gönder</button>
              </form>
              <div class="ai-hub-footnote">En fazla 5 görsel ekleyebilirsin.</div>
            </div>
          </div>

          <div class="ai-hub-prefs-backdrop" id="aiHubPrefsBackdrop" inert>
            <div class="ai-hub-prefs-drawer" id="aiHubPrefsDrawer" role="dialog" aria-modal="true" aria-label="AI Kişiselleştirme">
              <div class="ai-hub-prefs-head">
                <div>
                  <h3>AI Kişiselleştirme</h3>
                  <small>Talimatların tüm sohbetlerde ve sekmelerde geçerli olur.</small>
                </div>
                <button type="button" class="icon-action-btn" id="aiHubClosePrefsBtn" aria-label="Kapat">${ICON_CLOSE}</button>
              </div>
              <div class="ai-hub-prefs-body" id="aiHubPrefsBody"></div>
            </div>
          </div>
        </div>
      `;
      mainEl.appendChild(sec);
      this.bindEvents();
      this.mountPersonalizeIntoDrawer();
    }

    Router.refreshElements();
  },

  mountPersonalizeIntoDrawer() {
    const body = $("aiHubPrefsBody");
    const legacyStack = document.querySelector("#view-ai-profile .ai-profile-stack");
    if (body && legacyStack && !body.contains(legacyStack)) {
      body.appendChild(legacyStack);
    }
  },

  openSettingsDrawer() {
    this.mountPersonalizeIntoDrawer();
    if (typeof AiProfileManager !== "undefined") AiProfileManager.renderForm();
    this.settingsOpen = true;
    document.documentElement.classList.add("prefs-open");
    $("aiHubPrefsBackdrop").inert = false;
    $("aiHubClosePrefsBtn")?.focus({preventScroll:true});
  },

  closeSettingsDrawer() {
    this.settingsOpen = false;
    document.documentElement.classList.remove("prefs-open");
    $("aiHubPrefsBackdrop").inert = true;
    $("aiHubOpenPrefsBtn")?.focus({preventScroll:true});
  },

  setHistory(open, moveFocus = false) {
    const compact = this.compact.matches;
    this.historyOpen = open;
    const panel = $("aiHubSidebar");
    panel.classList.toggle("is-collapsed", !open);
    panel.inert = !open;
    $("aiHubToggleSbBtn").setAttribute("aria-expanded", String(open));
    $("aiHistoryScrim").hidden = !(compact && open);
    document.querySelector("#view-aurora-ai .ai-hub-main").inert = compact && open;
    if (moveFocus) $(open && compact ? "aiHistoryClose" : "aiHubToggleSbBtn").focus({preventScroll:true});
  },

  bindEvents() {
    this.compact = matchMedia("(max-width: 768px)");
    this.setHistory(!this.compact.matches);
    this.compact.addEventListener("change", e => this.setHistory(!e.matches));
    $("aiHubNewChatBtn").addEventListener("click", () => this.startNewChat());
    const stage = $("aiHubStage");
    const jump = $("aiJumpReply");
    jump.onclick = () => {
      const latest = $("aiHubMessages").lastElementChild;
      if (!latest) return;
      stage.focus({preventScroll:true});
      latest.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion:reduce)").matches ? "instant" : "smooth"});
      jump.hidden = true;
    };
    stage.addEventListener("scroll",()=>{
      if (!jump.hidden && stage.scrollHeight-stage.scrollTop-stage.clientHeight < 48) jump.hidden = true;
    },{passive:true});
    const titleInput = $("aiTitleInput");
    const measure = $("aiTitleMeasure");
    const fitTitle = () => { measure.textContent = titleInput.value; };
    titleInput.addEventListener("input", fitTitle);
    $("aiTitleTrigger").addEventListener("click", () => {
      if (this.sending || this.historyBusy) return Toast.show("İşlem tamamlanınca sohbet adını değiştirebilirsin.");
      const original = $("aiHubChatTitle").textContent;
      this.titleEdit = {id:this.activeSessionId,original};
      titleInput.value = original;
      fitTitle();
      measure.hidden = false;
      $("aiTitleTrigger").hidden = true;
      titleInput.hidden = false;
      titleInput.focus({preventScroll:true});
      titleInput.select();
    });
    titleInput.addEventListener("keydown", e => {
      if (e.isComposing || !["Enter","Escape"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      this.closeTitleEditor(true, e.key === "Enter");
    });
    titleInput.addEventListener("blur", () => this.closeTitleEditor(false,true));
    $("aiHubToggleSbBtn").addEventListener("click", () => this.setHistory(!this.historyOpen, true));
    for (const id of ["aiHistoryClose", "aiHistoryScrim"]) {
      $(id).addEventListener("click", () => this.setHistory(false, true));
    }
    // iOS and Android shrink the visual viewport differently when the keyboard opens.
    const viewport = window.visualViewport;
    if (viewport && document.documentElement.classList.contains("web-app")) {
      let frame;
      const resize = () => {
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const root = document.documentElement;
          if (!root.classList.contains("is-aurora-ai-view") || viewport.scale !== 1 || !this.compact.matches) {
            root.style.removeProperty("--chat-height");
            return;
          }
          const height = Math.round(viewport.height) + "px";
          if (root.style.getPropertyValue("--chat-height") !== height) root.style.setProperty("--chat-height", height);
        });
      };
      window.addEventListener("aurora:viewchange", resize);
      viewport.addEventListener("resize", resize, {passive:true});
      window.addEventListener("resize", resize, {passive:true});
      resize();
    }
    $("aiHubOpenPrefsBtn")?.addEventListener("click", () => this.openSettingsDrawer());
    $("aiHubClosePrefsBtn")?.addEventListener("click", () => this.closeSettingsDrawer());
    $("aiHubPrefsBackdrop")?.addEventListener("click", (e) => {
      if (e.target === $("aiHubPrefsBackdrop")) this.closeSettingsDrawer();
    });

    $("aiHubSearchInput")?.addEventListener("input", (e) => {
      this.searchQuery = e.target.value.trim().toLocaleLowerCase("tr-TR");
      clearTimeout(this.historySearchTimer);
      this.historyHits = new Set();
      const query=this.searchQuery, trash=this.inTrash;
      if (query.length>1) this.historySearchTimer=setTimeout(async()=>{
        try {
          const ids=await AuroraApi.ai.sessions.search(query,trash);
          if (query!==this.searchQuery || trash!==this.inTrash) return;
          this.historyHits = new Set(ids);
          this.renderSessionList();
        } catch (_) { /* Title and preview filtering remains available. */ }
      },240);
      this.selectedChats.clear();
      this.historyForm = "";
      this.renderSessionList();
    });

    $("aiRefreshSuggestions").addEventListener("click",()=>{
      this.refreshStarters();
      $("aiSuggestionStatus").textContent = "Yeni öneriler. " + this.lastStarters.join(", ");
    });
    window.addEventListener("aurora:viewchange",()=>{
      if (Router.currentView !== "aurora-ai") this.closeTitleEditor();
      if (Router.currentView === "aurora-ai" && !this.messages.length) {
        this.refreshStarters();
        this.renderWelcomeContext();
      }
    });
    $("aiHubSuggestions").addEventListener("click", event => {
      const chip = event.target.closest(".ai-hub-starter-chip");
      if (!chip || this.sending) return;
      if (chip.dataset.starterImg) return $("aiHubFileInput")?.click();
      const prompt = chip.dataset.starter;
      const field = $("aiHubInput");
      if (!prompt || !field) return;
      if (field.value.trim() || this.pendingImages.length) {
        field.focus();
        Toast.show("Önce taslağını gönder veya temizle.");
        return;
      }
      this.sendMessage(prompt);
    });

    const inp = $("aiHubInput");
    const autoResize = () => {
      if (!inp) return;
      inp.style.height = "auto";
      inp.style.height = `${Math.min(inp.scrollHeight, 140)}px`;
    };
    inp?.addEventListener("input", autoResize);
    inp?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing && (!this.compact.matches || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        this.sendMessage();
      }
    });

    $("aiHubForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      this.sendMessage();
    });

    const hubSendBtn = $("aiHubSendBtn");
    if (hubSendBtn && VoiceInput.isSupported() && !$("aiHubVoiceBtn")) {
      const micBtn = document.createElement("button");
      micBtn.type = "button";
      micBtn.id = "aiHubVoiceBtn";
      micBtn.className = "ai-hub-mic-btn";
      micBtn.title = "Sesli giriş (Türkçe konuş)";
      micBtn.setAttribute("aria-label", "Sesli giriş");
      micBtn.setAttribute("aria-pressed", "false");
      micBtn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>`;
      hubSendBtn.insertAdjacentElement("beforebegin", micBtn);
      micBtn.addEventListener("click", () => VoiceInput.toggle(micBtn, inp, autoResize));
    }


    $("aiHubAttachBtn")?.addEventListener("click", () => $("aiHubFileInput")?.click());
    $("aiHubFileInput")?.addEventListener("change", (e) => {
      const files = Array.from(e.target.files || []).filter((f) => f && f.type.startsWith("image/"));
      e.target.value = "";
      if (files.length) this.addImagesFromFiles(files);
    });

    const dropArea = $("aiHubDropArea");
    dropArea?.addEventListener("dragover", (e) => {
      e.preventDefault();
      dropArea.classList.add("is-drag-over");
    });
    dropArea?.addEventListener("dragleave", () => dropArea.classList.remove("is-drag-over"));
    dropArea?.addEventListener("drop", (e) => {
      e.preventDefault();
      dropArea.classList.remove("is-drag-over");
      const files = Array.from(e.dataTransfer?.files || []).filter((f) => f && f.type.startsWith("image/"));
      if (files.length) this.addImagesFromFiles(files);
    });

    document.addEventListener("paste", (e) => {
      if (Router.currentView !== "aurora-ai") return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const imgs = [];
      for (const it of items) {
        if (it.type && it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) imgs.push(f);
        }
      }
      if (!imgs.length) return;
      e.preventDefault();
      this.addImagesFromFiles(imgs);
    });

    document.addEventListener("keydown", (e) => {
      if (!$("view-aurora-ai")?.classList.contains("is-active")) return;
      const drawer = this.settingsOpen ? $("aiHubPrefsDrawer") :
        this.compact.matches && this.historyOpen ? $("aiHubSidebar") : null;
      if (!drawer) return;
      if (e.key === "Escape") {
        e.preventDefault();
        if (this.settingsOpen) this.closeSettingsDrawer();
        else this.setHistory(false, true);
      } else if (e.key === "Tab") {
        const stops = [...drawer.querySelectorAll("button,input,textarea,select,a[href],[tabindex]")].filter(el => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length);
        if (!stops.length) return;
        if (document.activeElement === (e.shiftKey ? stops[0] : stops.at(-1))) {
          e.preventDefault();
          (e.shiftKey ? stops.at(-1) : stops[0]).focus();
        }
      }
    });
  },

  async addImagesFromFiles(files) {
    const attachments = this.pendingImages;
    for (const f of files) {
      if (this.pendingImages.length >= 5) {
        Toast.show("En fazla 5 görsel eklenebilir");
        break;
      }
      try {
        const dataUrl = await VisionView.compressImage(f, 1280, 0.80);
        if (attachments !== this.pendingImages || attachments.length >= 5) return;
        attachments.push({ name: f.name || "Görsel", dataUrl });
      } catch (_) {}
    }
    this.renderPendingImages();
  },

  receiveScreenshot(dataUrl) {
    if (!dataUrl) return;
    Router.navigate("aurora-ai");
    if (this.pendingImages.length >= 5) {
      Toast.show("En fazla 5 görsel eklenebilir");
      return;
    }
    this.pendingImages.push({ name: "Ekran Taraması", dataUrl });
    this.renderPendingImages();
    if (!this.sending && this.pendingImages.length === 1 && !($("aiHubInput")?.value || "").trim()) {
      this.sendMessage("Bu ekran görüntüsündeki tarih, saat ve planları çıkar.");
    } else {
      Toast.show(`Görsel sohbete eklendi (${this.pendingImages.length}/5)`);
    }
  },

  renderPendingImages() {
    const strip = $("aiHubImgStrip");
    if (!strip) return;
    if (!this.pendingImages.length) {
      strip.classList.add("is-hidden");
      strip.innerHTML = "";
      return;
    }
    strip.classList.remove("is-hidden");
    strip.innerHTML = "";
    this.pendingImages.forEach((im, idx) => {
      const card = document.createElement("div");
      card.className = "ai-hub-img-thumb";
      card.innerHTML = `<img src="${escapeHtml(im.dataUrl)}" alt="${escapeHtml(im.name)}" /><button type="button" aria-label="Kaldır">${ICON_CLOSE}</button>`;
      card.querySelector("button")?.addEventListener("click", () => {
        this.pendingImages.splice(idx, 1);
        this.renderPendingImages();
      });
      strip.appendChild(card);
    });
  },

  onEnterView() {
    if (this.followOnReturn) requestAnimationFrame(() => {
      if (!this.followOnReturn) return;
      const stage = $("aiHubStage");
      if (stage?.clientHeight) {
        stage.scrollTop = stage.scrollHeight;
        this.followOnReturn = false;
      }
    });
    if (this.compact.matches) this.setHistory(false);
    this.mountPersonalizeIntoDrawer();
    this.loadSessions();
  },

  closeTitleEditor(focus = false, save = false) {
    const edit = this.titleEdit;
    if (!edit) return;
    this.titleEdit = null;
    const input = $("aiTitleInput");
    const title = input.value.trim();
    input.hidden = true;
    $("aiTitleMeasure").hidden = true;
    $("aiTitleTrigger").hidden = false;
    if (focus) $("aiTitleTrigger").focus({preventScroll:true});
    if (!save || !title || edit.id !== this.activeSessionId || title === edit.original) return;
    if (edit.id) this.changeChats("rename",[edit.id],title);
    else {
      this.draftTitle = title;
      $("aiHubChatTitle").textContent = title;
    }
  },

  collapsedGroups: new Set(),
  historyHits: new Set(),
  selectedChats: new Set(),
  selecting: false,
  inTrash: false,
  undoChats: [],
  listRequest: 0,

  async loadSessions() {
    const request = ++this.listRequest;
    try {
      const d = await AuroraApi.ai.sessions.list();
      if (request !== this.listRequest || !d?.ok || !Array.isArray(d.sessions)) return;
      this.sessions = d.sessions;
      this.renderSessionList();
    } catch (_) {}
  },

  async generateTitle(id, expected) {
    try {
      const result = await AuroraApi.ai.sessions.generateTitle(id,expected);
      if (!result?.ok || !result.title) return;
      if (this.activeSessionId === id && $("aiHubChatTitle")?.textContent === expected)
        $("aiHubChatTitle").textContent = result.title;
      await this.loadSessions();
    } catch (_) { /* The original title is still saved. */ }
  },

  resetSelection(selecting = false) {
    this.selecting = selecting;
    this.selectedChats.clear();
    this.historyForm = "";
    this.renderSessionList();
  },

  async changeChats(op, ids = Array.from(this.selectedChats), group = "") {
    if (this.historyBusy || !ids.length) return;
    if (ids.includes(this.sendingId)) return Toast.show("Yanıt tamamlandığında bu sohbeti düzenleyebilirsin.");
    if (op === "purge" && !window.confirm(ids.length + " sohbet kalıcı olarak silinecek. Bu işlem geri alınamaz. Devam edilsin mi?")) return;
    this.historyBusy = true;
    const editing = op === "rename";
    try {
      const d = op === "rename" ? await AuroraApi.ai.sessions.rename(ids[0],group)
        : await AuroraApi.ai.sessions.organize(ids,op,group);
      if (!d?.ok) throw Error();
      this.listRequest++;
      const chosen = new Set(ids);
      if (op === "purge") {
        this.sessions = this.sessions.filter(s => !chosen.has(s.id));
        for (const id of chosen) this.drafts.delete(id);
      }
      for (const s of this.sessions) {
        if (!chosen.has(s.id)) continue;
        if (op === "group") s.groupName = group;
        if (op === "rename") s.title = group;
        if (op === "trash" || op === "restore") s.trashed = op === "trash";
      }
      if (op === "trash") {
        this.undoChats = [...ids];
        if (chosen.has(this.activeSessionId)) this.startNewChat();
        Toast.show(ids.length + " sohbet çöp kutusuna taşındı.");
      } else if (op === "restore" || op === "purge") {
        this.undoChats = this.undoChats.filter(id => !chosen.has(id));
        if (op === "restore") {
          Toast.show("Sohbetler geri yüklendi.");
          requestAnimationFrame(()=>document.querySelectorAll("#aiHubSessionList [data-chat]").forEach(row=>{
            if(chosen.has(row.dataset.chat))AuroraFeedback.restore(row);
          }));
        }
      } else if (op === "rename" && chosen.has(this.activeSessionId)) {
        $("aiHubChatTitle").textContent = group;
      }
      if (editing) this.renderSessionList();
      else this.resetSelection();
      this.loadSessions();
      return true;
    } catch (_) {
      Toast.show("Sohbetler güncellenemedi. Tekrar dene.");
    } finally {
      this.historyBusy = false;
    }
  },

  renderSessionList() {
    const list = $("aiHubSessionList"), tools = $("aiHistoryTools");
    if (!list || !tools || Router.currentView !== "aurora-ai") return;
    const key = JSON.stringify([this.activeSessionId,this.searchQuery,this.inTrash,this.selecting,
      [...this.selectedChats],[...this.historyHits],this.undoChats,this.historyForm,this.sessions]);
    if (key === this._listKey) return;
    this._listKey = key;
    const filtered = this.sessions.filter(s => Boolean(s.trashed) === this.inTrash &&
      (!this.searchQuery || this.historyHits.has(s.id) || [s.title,s.preview,s.groupName].join(" ").toLocaleLowerCase("tr-TR").includes(this.searchQuery)));
    const node = (tag,cls,label) => {
      const el = document.createElement(tag);
      el.className = cls;
      if (label != null) el.textContent = label;
      return el;
    };
    const button = (root,text,run,cls="history-action") => {
      const b = node("button",cls,text);
      b.type = "button";
      b.addEventListener("click",run);
      root.append(b);
      return b;
    };
    const previous = document.activeElement;
    const focusId = list.contains(previous) ? previous.closest("[data-chat]")?.dataset.chat : null;
    const heading = node("div","history-line");
    const n = this.selectedChats.size;
    heading.append(node("strong","",this.selecting ? n+" seçili" : this.inTrash ? "Çöp kutusu" : "Sohbetler"));
    if (filtered.length || this.selecting)
      button(heading,this.selecting?"Vazgeç":"Seç",()=>this.resetSelection(!this.selecting));
    if (!this.selecting) {
      const count = this.sessions.filter(s=>s.trashed).length;
      button(heading,this.inTrash?"Geri":"Çöp kutusu"+(count?" · "+count:""),()=>{
        this.inTrash=!this.inTrash;
        this.searchQuery = $("aiHubSearchInput").value = "";
        this.resetSelection();
      });
    }
    tools.replaceChildren(heading);
    if (this.selecting) {
      const bar = node("div","history-line");
      const all = filtered.length && filtered.every(s=>this.selectedChats.has(s.id));
      button(bar,all?"Seçimi kaldır":"Tümünü seç",()=>{
        for (const s of filtered) all?this.selectedChats.delete(s.id):this.selectedChats.add(s.id);
        this.historyForm = "";
        this.renderSessionList();
      });
      if (n) {
        if (this.inTrash) button(bar,"Geri yükle",()=>this.changeChats("restore"));
        else {
          button(bar,"Grupla",()=>{
            this.historyForm="group";
            this.renderSessionList();
            $("chatGroupInput")?.focus();
          });
        }
        button(bar,this.inTrash?"Kalıcı sil":"Sil",()=>this.changeChats(this.inTrash?"purge":"trash"),"history-action danger");
      }
      tools.append(bar);
      if (n && this.historyForm) {
        const form=node("form","history-line");
        const field=node("input","ai-hub-search-input");
        field.id="chatGroupInput";
        field.placeholder="Grup adı";
        field.setAttribute("aria-label",field.placeholder);
        field.maxLength=36;
        field.required=true;
        form.append(field);
        const submit=node("button","history-action","Kaydet");
        submit.type="submit";
        form.append(submit);
        form.addEventListener("submit",ev=>{
          ev.preventDefault();
          if (field.value.trim()) this.changeChats("group",undefined,field.value.trim());
        });
        tools.append(form);
        const choices=node("div","history-line group-options");
        button(choices,"Gruptan çıkar",()=>this.changeChats("group"));
        for (const name of new Set(this.sessions.filter(s=>!s.trashed && s.groupName).map(s=>s.groupName)))
          button(choices,name,()=>this.changeChats("group",undefined,name));
        tools.append(choices);
      }
    } else if (this.undoChats.length && !this.inTrash) {
      button(tools,this.undoChats.length+" sohbet silindi · Geri al",()=>this.changeChats("restore",this.undoChats),"history-action undo-chat");
    }
    const groups = new Map();
    for (const s of filtered) {
      const name = s.groupName || "";
      if (!groups.has(name)) groups.set(name,[]);
      groups.get(name).push(s);
    }
    const rows=document.createDocumentFragment();
    if (!filtered.length) rows.append(node("div","ai-hub-empty-sb",this.searchQuery?"Eşleşen sohbet yok":this.inTrash?"Çöp kutusu boş":"Henüz kayıtlı sohbet yok"));
    let refocus;
    for (const [name,items] of groups) {
      const section=node("details","chat-group");
      section.dataset.group = name;
      section.open = !!this.searchQuery || !this.collapsedGroups.has(name);
      section.addEventListener("toggle", () => {
        if (!section.isConnected || this.searchQuery) return;
        if (section.open) this.collapsedGroups.delete(name);
        else this.collapsedGroups.add(name);
      });
      const summary=node("summary","", (name || "Gruplanmamış")+" · "+items.length);
      if (name || groups.size>1) section.append(summary);
      const root = name || groups.size>1 ? section : rows;
      if (root===section) rows.append(section);
      for (const s of items) {
        const selected=this.selectedChats.has(s.id);
        const row=node("div","ai-hub-session-row"+(s.id===this.activeSessionId?" is-active":"")+(selected?" is-picked":""));
        row.dataset.chat=s.id;
        const pick = () => {
          if (!this.selecting && !this.inTrash) return this.openSession(s.id);
          this.selecting=true;
          selected ? this.selectedChats.delete(s.id) : this.selectedChats.add(s.id);
          this.historyForm="";
          this.renderSessionList();
        };
        const open=button(row,"",pick,"ai-hub-session-btn");
        open.title=s.title;
        if (this.selecting || this.inTrash) open.setAttribute("aria-pressed",String(selected));
        else if (s.id===this.activeSessionId) open.setAttribute("aria-current","true");
        open.append(node("span","ai-hub-session-title",s.title));
        const info=[];
        if (s.updatedAt && Number.isFinite(Date.parse(s.updatedAt))) info.push(this.chatDate.format(new Date(s.updatedAt)));
        if (Number.isInteger(s.messageCount)) info.push(s.messageCount+" mesaj");
        if (this.drafts.has(s.id)) info.unshift("Taslak");
        if (info.length) open.append(node("small","chat-meta",info.join(" · ")));
        if (!this.selecting) {
          const action=this.inTrash?"Geri yükle":"Çöp kutusuna taşı";
          const del=button(row,"",()=>this.changeChats(this.inTrash?"restore":"trash",[s.id]),"ai-hub-session-del");
          if (this.inTrash) del.textContent="↶";
          else del.innerHTML=ICON_CLOSE;
          del.title=action;
          del.setAttribute("aria-label",s.title+" · "+action);
        }
        if (s.id===focusId) refocus=open;
        root.append(row);
      }
    }
    list.replaceChildren(rows);
    refocus?.focus({preventScroll:true});
  },
  chatDate: new Intl.DateTimeFormat("tr-TR",{day:"numeric",month:"short",year:"numeric"}),

  // Unsaved text and compressed attachments never cross conversation boundaries.
  // Keep a bounded in-memory set only. Nothing is written to localStorage.
  drafts: new Map(),
  switchDraft(next) {
    const current = this.activeSessionId;
    if (next === current) return;
    const input = $("aiHubInput");
    const draft = this.drafts.get(next);
    this.drafts.delete(next);
    if (input.value || this.pendingImages.length) {
      this.drafts.set(current,{text:input.value,images:this.pendingImages});
      if (this.drafts.size>8) this.drafts.delete(this.drafts.keys().next().value);
    }
    this.draftTitle = "";
    this.pendingImages = draft?.images || [];
    input.value = draft?.text || "";
    input.dispatchEvent(new Event("input"));
    this.renderPendingImages();
  },

  sessionEpoch: 0,
  resetDraftTitle() {
    if (this.activeSessionId || this.sending) return;
    this.closeTitleEditor();
    this.draftTitle = "";
    if ($("aiHubChatTitle")) $("aiHubChatTitle").textContent = "Yeni Sohbet";
  },

  startNewChat() {
    this.closeTitleEditor();
    this.switchDraft("");
    if (this.compact.matches) this.setHistory(false);
    this.inTrash = false;
    this.selecting = false;
    this.selectedChats.clear();
    this.historyForm = "";
    this.sessionEpoch++;
    this.activeSessionId = "";
    this.messages = [];
    this.resetDraftTitle();
    this.refreshStarters();
    this.renderMessages();
    this.renderSessionList();
    $("aiHubInput")?.focus();
  },

  async openSession(sessionId) {
    if (sessionId === this.activeSessionId) {
      if (this.compact.matches) this.setHistory(false, true);
      return;
    }
    const epoch = ++this.sessionEpoch;
    try {
      const d = await AuroraApi.ai.sessions.get(sessionId);
      if (epoch !== this.sessionEpoch) return;
      if (!d || !d.ok || !d.session) return;
      this.closeTitleEditor();
      this.switchDraft(d.session.id);
      this.activeSessionId = d.session.id;
      if (this.compact.matches) this.setHistory(false, true);
      this.messages = Array.isArray(d.session.messages) ? d.session.messages : [];
      if ($("aiHubChatTitle")) $("aiHubChatTitle").textContent = d.session.title || "Sohbet";
      this.renderMessages();
      this.renderSessionList();
    } catch (_) {}
  },

  renderReply(container, message) {
    if (message._pending) {
      container.setAttribute("role","status");
      container.setAttribute("aria-live","polite");
      container.classList.add("ai-progress");
      container.setAttribute("aria-atomic","true");
      container.innerHTML = '<svg class="ai-pulse" width="32" height="24" viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M3 16C10 16 9 4 16 4S22 16 29 16"/><path d="M3 12C10 12 9 20 16 20S22 8 29 8"/><path d="M3 14Q7 4 16 12T29 10"/></svg><span class="ai-progress-label"></span>';
      container.querySelector(".ai-progress-label").textContent = message.content;
      return;
    }
    const content = String(message.content || "").trim();
    if (message.role === "user") {
      container.textContent = content;
      return;
    }
    let list = null;
    for (const raw of DateUtils.formatAiDates(content).split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) { list = null; continue; }
      const bullet = line.match(/^([-*•]|\d+[.)])\s+/);
      const tag = bullet ? (/^\d/.test(bullet[1]) ? "ol" : "ul") : "";
      if (!tag) list = null;
      else if (list?.localName !== tag) {
        list = document.createElement(tag);
        container.append(list);
      }
      const node = document.createElement(tag ? "li" : "p");
      if (/^#{1,6} /.test(line)) node.className = "chat-heading";
      const value = line.slice(bullet?.[0].length || 0).replace(/^#{1,6} /, "");
      for (const part of value.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
        const size = part.startsWith("**") && part.endsWith("**") && part.length > 4 ? 2 :
          part.startsWith("`") && part.endsWith("`") && part.length > 2 ? 1 : 0;
        if (!size) { node.append(part); continue; }
        const span = document.createElement(size === 2 ? "strong" : "code");
        span.textContent = part.slice(size, -size);
        node.append(span);
      }
      (list || container).append(node);
    }
    const target = message.actions?.find(a => a?.op === "openDay" || a?.op === "savedEvent" || a?.op === "savedWeek");
    AiNavigation.link(container,target?.date);
  },

  refreshStarters() {
    const list = $("aiHubSuggestions");
    if (!list || this.messages.length) return;
    const now = new Date();
    const today = DateUtils.toLocalDateStr(now);
    const pending = DataStore.getItemsByDate(today).filter(it=>!it.completed);
    const evening = now.getHours() >= 18;
    const demo = Boolean(window.__AURORA_DEMO_ADAPTER__);
    const context = [
      evening ? ["Yarına hazırlan","Yarınki planlarıma göre bu akşam ne hazırlayabilirim?"] :
        ["Güne yön ver","Bugün için gerçekçi bir başlangıç planı öner."],
      pending.length ? ["Önceliklerim","Bugün kalan işlerimi öncelik sırasına koy."] :
        ["Boş saat bul","Yarın takvimimde boş bir saat bul ve çalışma süresi öner."],
      ["Haftaya bak","Bu haftanın en yoğun günleri hangileri?"],
      ["Kısa bir mola","Takvimime göre bir sonraki molayı ne zaman verebilirim?"],
      ["Yarınki planım","Yarınki planlarımı saat sırasıyla özetle."],
    ];
    if (pending.length > 1) context.push(["Çakışmaları bul","Bugün çakışan planlarım var mı? Varsa uygun saatler öner."]);
    if (!demo) context.push(["Yarınki rutinlerim","Yarınki rutinlerim neler?"]);
    const ideas = [
      ["Tatil fırsatları","Tatil fırsatlarını nasıl kullanırım?"],
      ["Notları planla","Notlarımı takvime nasıl eklerim?"],
      ["Günlük akış","Günlük akışı nasıl kullanırım?"],
      ["Hızlı arama","Hızlı arama nasıl çalışır?"],
      ["Sohbet edelim","Günüm hakkında bana bir soru sor."],
      ["Birlikte düşünelim","Ertelediğim bir işi küçük adımlara bölmeme yardım et. Önce hangi iş olduğunu sor."],
      ["Odak önerisi","Dikkatimi toplamak için kısa bir egzersiz öner."],
    ];
    if (!demo) ideas.push(
      ["Zinciri kırma","Zinciri kırma nedir, nasıl kullanırım?"],
      ["Doğum günleri","Doğum günü hatırlatıcısı nasıl eklenir?"],
      ["Otomasyon kur","Otomasyon nasıl kurulur? Bir örnek verir misin?"],
      ["Karalamayi keşfet","Karalama ne işe yarar?"],
      ["Odak Stüdyosu","Odak Stüdyosu nasıl kullanılır?"],
      ["Yedekleme","Planlarımı nasıl yedeklerim?"]
    );
    // Remember only the previous labels, never titles, prompts or chat history.
    const key = "aurora.starters.v1";
    let previous = this.lastStarters;
    if (!previous) {
      try { previous = JSON.parse(localStorage.getItem(key)); } catch (_) {}
    }
    const seen = new Set(Array.isArray(previous) ? previous : []);
    const pick = (pool,count) => {
      const available = pool.filter(([label])=>!seen.has(label));
      const result = [];
      while (available.length && result.length < count) {
        result.push(available.splice(Math.floor(Math.random()*available.length),1)[0]);
      }
      return result;
    };
    const next = Regions.en() ? [
      ["Today’s plans","Summarize my plans today"],["Check conflicts","Find schedule conflicts today"],
      ["Free time","Find a free slot"],["Streaks","How do streaks work?"],["Holidays","How do I add a holiday calendar?"]
    ] : [...pick(context,2),...pick(ideas,3)];
    this.lastStarters = next.map(([label])=>label);
    try { localStorage.setItem(key, JSON.stringify(this.lastStarters)); } catch (_) {}
    const scan = list.querySelector("[data-starter-img]");
    list.replaceChildren(...next.map(([label,prompt])=>{
      const button = document.createElement("button");
      button.type = "button";
      button.className = "ai-hub-starter-chip";
      button.textContent = label;
      button.title = prompt;
      button.setAttribute("aria-label",label+" · "+prompt);
      button.dataset.starter = prompt;
      return button;
    }),scan);
  },

  renderWelcomeContext() {
    const pill = $("aiHubContextPill");
    const text = $("aiHubContextText");
    if (!pill || !text || typeof DataStore === "undefined" || typeof DateUtils === "undefined") return;
    const todayStr = DateUtils.toLocalDateStr();
    const todayItems = DataStore.getItemsByDate(todayStr) || [];
    const remaining = todayItems.filter((it) => !it.completed);
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const nextUp = remaining
      .filter((it) => it.time && /^\d{2}:\d{2}$/.test(it.time))
      .map((it) => {
        const [h, m] = it.time.split(":").map(Number);
        return { it, start: h * 60 + m };
      })
      .filter((x) => x.start >= nowMin)
      .sort((a, b) => a.start - b.start)[0];

    if (Regions.en()) {
      text.textContent=nextUp ? "Up next · "+nextUp.it.time+" "+nextUp.it.title : remaining.length+" remaining today";
    } else if (!todayItems.length) {
      text.textContent = "Bugün takvimin serbest · Odak bloğu planlayabilirsin";
    } else if (!remaining.length) {
      text.textContent = `Bugünkü ${todayItems.length} planın tamamı bitti`;
    } else if (nextUp) {
      text.textContent = `Bugün ${remaining.length} plan kaldı · Sıradaki: ${nextUp.it.time} ${nextUp.it.title}`;
    } else {
      text.textContent = `Bugün ${remaining.length} aktif planın var`;
    }
    pill.classList.remove("is-hidden");
  },

  renderMessages(incoming = false) {
    const welcome = $("aiHubWelcome");
    const box = $("aiHubMessages");
    const stage = $("aiHubStage");
    if (!box) return;
    const readTop=stage?.scrollTop || 0;
    const reading = incoming && stage?.clientHeight > 0 &&
      stage.scrollHeight - stage.clientHeight - stage.scrollTop > 56;
    $("aiJumpReply").hidden = !reading;
    this.followOnReturn = false;
    if (!this.messages.length) {
      welcome?.classList.remove("is-hidden");
      if (!this.lastStarters) this.refreshStarters();
      this.renderWelcomeContext();
      box.classList.add("is-hidden");
      box.innerHTML = "";
      return;
    }

    welcome?.classList.add("is-hidden");
    box.classList.remove("is-hidden");
    const previous = [...box.children];
    this.messages.forEach((m, index) => {
      if (previous[index]?._message === m) return;
      const item = document.createElement("div");
      item.className = `ai-hub-msg is-${m.role === "user" ? "user" : "assistant"}`;
      item._message = m;
      const imgTag = Number.isInteger(m.imagesCount) && m.imagesCount > 0 ? `<div class="ai-hub-msg-img-badge">${AURORA_ICONS.image}<span>${m.imagesCount} görsel eklendi</span></div>` : "";
      item.innerHTML = m._pending ? '<div class="ai-progress"></div>' : `
        <div class="ai-hub-bubble">
          ${imgTag}
          <div class="chat-author">${m.role === "user" ? "Sen" : "Aurora AI"}</div>
          <div class="ai-hub-msg-text"></div>
        </div>
      `;

      this.renderReply(item.querySelector(m._pending ? ".ai-progress" : ".ai-hub-msg-text"), m);
      if (m.role !== "user" && Array.isArray(m.actions) && m.actions.length) {
        const actsWrap = document.createElement("div");
        actsWrap.className = "ai-hub-actions";
        m.actions.forEach((act) => {
          if (act?.op === "dayPlan") {
            const button=document.createElement("button");
            button.type="button";
            button.className="ai-hub-act-btn";
            button.textContent="Uygun saatleri göster";
            button.onclick=()=>DayPlan.open();
            actsWrap.append(button);
            return;
          }
          if (act?.op === "annualPrompt") {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "ai-hub-act-btn";
            button.textContent = "Takvim formunu aç";
            button.onclick = () => {
              document.querySelector('#calModeSwitcher [data-cal-mode="month"]')?.click();
              CalendarView.focusDate(act.startDate || DateUtils.toLocalDateStr());
              Router.navigate("calendar");
              CalendarView.resetForm();
              $("calItemType").value = act.kind;
              $("calItemTitle").value = act.title || "";
              $("calItemTime").value = act.time || "";
              $("calItemTime").dataset.allDay = String(!!act.allDay);
              CalendarView.syncAnnualHint();
              $("calItemTitle").focus();
            };
            actsWrap.appendChild(button);
            return;
          }
          if (act?.op === "appControl") {
            if (window.AuroraControls) actsWrap.appendChild(window.AuroraControls.button(act));
            return;
          }
          if (act?.op === "savedAutomation" || act?.op === "savedWeek" || act?.op === "savedEvent") {
            actsWrap.appendChild(WeekPlan.savedButton(act));
            return;
          }
          if (act?.op === "addWeek") {
            const week = WeekPlan.button(act);
            if (week) actsWrap.appendChild(week);
            return;
          }
          const btn = document.createElement("button");
          btn.type = "button";
          if (!DateUtils.canSuggest(act)) return;
          const isDel = act.op === "delete";
          const isMove = act.op === "reschedule";
          if (isMove && (!act.itemId || !act.from || !act.date || !act.time)) return;
          if (isDel && !act.itemId || act.mode === "open" && !act.existingItemId) return;
          if (!isDel && act.mode !== "open" && !(act.title || act.label)) return;
          if (act.date && !/^\d{4}-\d\d-\d\d$/.test(act.date)) return;
          const isOpen = act.mode === "open" && act.existingItemId;
          btn.className = `ai-hub-act-btn${isDel ? " is-danger" : ""}`;
          const when = act.date || act.time ? AiNavigation.when(act.date,act.time) : "";
          btn.innerHTML = isDel
            ? `${AURORA_ICONS.trash}<span>Sil · ${escapeHtml(act.label || act.title)}</span>`
            : isOpen
              ? `${AURORA_ICONS.external}<span>Günlük akışta aç · ${escapeHtml(act.title)}</span>`
              : `${AURORA_ICONS.plus}<span>${act.type === "note" ? "Not ekle" : "Takvime ekle"} · ${escapeHtml(act.title || act.label)}${when ? " · " + escapeHtml(when) : ""}</span>`;
          if (isMove) {
            const original = AiNavigation.when(act.from.date,act.from.time);
            btn.textContent = Regions.msg("Taşı · ","Move · ") + act.title + " · " + original + " → " + (act.from.date === act.date ? act.time : when);
          }
          btn.addEventListener("click", async () => {
            if (btn.disabled) return;
            if (!DateUtils.canSuggest(act)) {
              btn.remove();
              Toast.show("Bu önerinin saati geçti.");
              return;
            }
            if (isMove) {
              btn.disabled = true;
              const result = await DataStore.moveChatEvent(act);
              if (result?.ok) {
                btn.textContent = Regions.msg("Taşındı · ","Moved · ") + when;
                Toast.show("Etkinlik taşındı.");
              } else {
                btn.disabled = false;
                Toast.show("Taşınamadı. Kaydı ve hedef saati kontrol et.");
              }
              return;
            }
            if (isOpen) {
              AiNavigation.open("timeline",act.existingDate || act.date);
              return;
            }
            if (isDel) {
              const record = DataStore.getItemById(act.itemId);
              if (!record) return Toast.show("Kayıt bulunamadı.");
              if (!btn.dataset.confirmUntil || Number(btn.dataset.confirmUntil) < Date.now()) {
                const label = btn.textContent;
                btn.textContent = "Silmeyi onayla · " + record.title;
                btn.dataset.confirmUntil = String(Date.now() + 6000);
                setTimeout(() => {
                  if (!btn.disabled) btn.textContent = label;
                  delete btn.dataset.confirmUntil;
                }, 6000);
                return;
              }
            }
            btn.disabled = true;
            const result = await DataStore.applyChatProposal(isDel ? act.itemId : null, {
              type: act.type === "note" ? "note" : "event",
              title: act.title || act.label,
              content: act.content || "",
              date: act.date || (act.time ? DateUtils.toLocalDateStr() : ""),
              time: act.time || "",
              priority: Number(act.priority) || 0,
              durationMin: Number(act.durationMin) || 60,
              tags: Array.isArray(act.tags) ? act.tags : [],
              shortLabel: act.shortLabel || "",
              source: "ai-hub",
            });
            if (result?.existing) {
              btn.textContent = "Zaten kayıtlı";
              return;
            }
            if (!result || result.error || result.ok === false) {
              btn.textContent = "Yeniden dene";
              btn.disabled = false;
              Toast.show("İşlem doğrulanamadı. Kayıtlarını kontrol et.");
              return;
            }
            btn.textContent = isDel ? "Silindi" : "Eklendi";
            Toast.show(isDel ? "Kayıt silindi" : act.type === "note" ? "Not eklendi" : "Takvime eklendi");
          });
          actsWrap.appendChild(btn);
        });
        if (actsWrap.childElementCount) item.querySelector(".ai-hub-bubble")?.appendChild(actsWrap);
      }

      if (previous[index]) previous[index].replaceWith(item);
      else box.appendChild(item);
    });
    while (box.childElementCount > this.messages.length) box.lastElementChild.remove();

    if (reading) {
      // WebKit may re-anchor the scroller when a pending bubble is replaced.
      stage.scrollTop=readTop;
    }
    if (stage && !reading) {
      const latest = box.lastElementChild;
      const follow = () => {
        if (!latest?.isConnected || latest !== box.lastElementChild) return;
        if (stage.clientHeight) {
          if (incoming && latest.offsetHeight > stage.clientHeight - 40) {
            stage.scrollTop += latest.getBoundingClientRect().top - stage.getBoundingClientRect().top - 12;
          } else stage.scrollTo({top:stage.scrollHeight,behavior:"instant"});
          this.followOnReturn = false;
        } else this.followOnReturn = true;
      };
      requestAnimationFrame(follow);
    }
  },

  async sendMessage(overrideText = "") {
    if (this.titleEdit) return $("aiTitleInput").focus();
    if (this.sending) return;
    const inp = $("aiHubInput");
    const text = (overrideText || inp?.value || "").trim();
    const imgs = this.pendingImages.map((x) => x.dataUrl);
    if (!text && !imgs.length) return;

    const epoch = ++this.sessionEpoch;
    const attachments = this.pendingImages;
    this.sending = true;
    const sendBtn = $("aiHubSendBtn");
    if (sendBtn) sendBtn.disabled = true;
    if (inp && !overrideText) {
      inp.value = "";
      inp.style.height = "auto";
    }
    this.pendingImages = [];
    this.renderPendingImages();

    let generateFor = "";
    // Create a persisted session on first message
    if (!this.activeSessionId) {
      try {
        const sd = await AuroraApi.ai.sessions.create(this.draftTitle || (text || "Görsel Analizi").slice(0, 52));
        if (epoch !== this.sessionEpoch || !sd?.ok || !sd.session?.id) throw new Error();
        {
          this.activeSessionId = sd.session.id;
          if (text && !this.draftTitle) generateFor = sd.session.title;
          this.draftTitle = "";
          if ($("aiHubChatTitle")) $("aiHubChatTitle").textContent = sd.session.title;
        }
      } catch {
        this.sending = false;
        if (sendBtn) sendBtn.disabled = false;
        if (epoch === this.sessionEpoch) {
          if (inp) inp.value = [text, inp.value].filter(Boolean).join("\n");
          this.pendingImages = [...attachments, ...this.pendingImages].slice(0, 5);
          this.renderPendingImages();
          Toast.show("Sohbet başlatılamadı. Tekrar dene.");
        }
        return;
      }
    }

    const targetSessionId = this.activeSessionId;
    this.sendingId = targetSessionId;
    // A failed follow-up on an older build may sit between a draft and its correction.
    let draftIndex = this.messages.length - 1;
    const last = this.messages[draftIndex];
    if (last?.role === "assistant" && !last.actions?.length &&
        (!last.content?.trim() || last.content === "Yanıt alamadım. Tekrar dener misin?") &&
        this.messages[draftIndex-1]?.role === "user" &&
        this.messages[draftIndex-2]?.actions?.[0]?.op === "annualPrompt") draftIndex -= 2;
    const draftTurn = this.messages[draftIndex];
    let pendingAnnual = draftTurn?.role === "assistant" ? draftTurn.actions?.[0] : null;
    // Earlier releases kept only the kind. Recover the user's preceding draft.
    if (pendingAnnual?.op === "annualPrompt" && !pendingAnnual.startDate && !pendingAnnual.title) {
      const prior = this.messages[draftIndex-1];
      if (prior?.role === "user") {
        const recovered = WeekPlan.command(prior.content).calendarPlan;
        if (recovered?.op === "annualPrompt" && recovered.kind === pendingAnnual.kind) pendingAnnual = recovered;
      }
    }
    const histSnapshot = this.messages.filter(m => !m._pending && !m._failed).slice(-10).map((m) => ({ role: m.role, content: m.content }));
    this.messages.push({ role: "user", content: text || "Görseli incele", imagesCount: imgs.length });
    this.messages.push({ role: "assistant", content: "Düşünüyor", actions: [], _pending: true });
    this.renderMessages();

    let unlistenChunk = null;
    try {
      const tauriListen = window.__TAURI__?.event?.listen;
      if (typeof tauriListen === "function") {
        unlistenChunk = await tauriListen("aurora:ai-chunk", (ev) => {
          const p = ev?.payload;
          if (p?.sessionId !== targetSessionId || this.activeSessionId !== targetSessionId || p.phase !== "writing") return;
          const pending = this.messages.find(m => m._pending);
          if (!pending || pending.content === "Yanıt yazılıyor") return;
          pending.content = "Yanıt yazılıyor";
          const status = $("aiHubMessages")?.querySelector(".ai-progress-label");
          if (status) status.textContent = pending.content;
        });
      }
      const intent = imgs.length ? {} : WeekPlan.command(text,pendingAnnual);
      const send = (operationId) => AuroraApi.ai.chat({
        operationId,
        message: text,
        ...intent,
        ...(AuroraApi.isDesktop() && !imgs.length && typeof HabitChains !== "undefined"
          ? {chainSummary: HabitChains.summary()} : {}),
        sessionId: targetSessionId,
        history: histSnapshot,
        imageDataUrls: imgs,
      });
      const d = intent.calendarPlan || intent.undoLast ? await DataStore.calendarChat(()=>send()) : await ClassicTasks.run(id=>send(id));
      if (this.activeSessionId === targetSessionId) {
        this.messages = this.messages.filter((m) => !m._pending);
        this.messages.push({
          role: "assistant",
          _failed: !d?.reply?.trim(),
          content: d?.reply?.trim() || (intent.calendarPlan || intent.undoLast
            ? "Takvim değişikliğini doğrulayamadım. Tekrar denemeden önce takvimini kontrol et."
            : "Yanıt tamamlanmadı. Mesajını yeniden gönderebilirsin."),
          actions: Array.isArray(d?.actions) ? d.actions : [],
        });
        if (d?.session?.title && $("aiHubChatTitle")) {
          $("aiHubChatTitle").textContent = d.session.title;
        }
        this.renderMessages(true);
      }
      this.loadSessions();
      if (generateFor && d?.reply?.trim()) this.generateTitle(targetSessionId,d.session?.title || generateFor);
    } catch (_) {
      if(_===ClassicTasks.cancelled){
        if(this.activeSessionId===targetSessionId){
          if(this.messages.at(-1)?._pending)this.messages.splice(-2);
          if(inp && !overrideText)inp.value=[text,inp.value].filter(Boolean).join("\n");
          this.pendingImages=[...attachments,...this.pendingImages].slice(0,5);
          this.renderPendingImages();
          this.renderMessages();
        }
        return;
      }
      if (this.activeSessionId === targetSessionId) {
        this.messages = this.messages.filter((m) => !m._pending);
        this.messages.push({ role: "assistant", _failed: true, content: "Bağlantı hatası oluştu, lütfen tekrar dene.", actions: [] });
        this.renderMessages(true);
      }
    } finally {
      this.sendingId = "";
      if (typeof unlistenChunk === "function") {
        try { unlistenChunk(); } catch {}
      }
      this.sending = false;
      if (sendBtn) sendBtn.disabled = false;
      if (!this.compact.matches && epoch === this.sessionEpoch && Router.currentView === "aurora-ai" && !this.settingsOpen && document.activeElement === document.body) inp?.focus({preventScroll:true});
    }
  },
};

window.AuroraAiHub = AuroraAiHub;


// ==========================================================================
// Daily AI Quick Action Sync (Priority Accuracy, Green->Purple Morph, Silent Open)
// ==========================================================================
