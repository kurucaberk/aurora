const SettingsView = {
  initAvatar() {
    const stack = document.querySelector("#view-settings .settings-stack");
    const profile = document.querySelector('.sidebar [data-view="settings"]');
    if (!stack || !profile || document.getElementById("northPortrait")) return;
    const card = document.createElement("section");
    card.id = "northPortrait";
    card.className = "settings-card";
    card.innerHTML = '<h3>Profil resmi <span class="portrait-preview" aria-hidden="true"></span></h3><div class="portrait-list" role="group" aria-label="Profil resmi seç"></div><small role="status">Yalnızca bu cihazda saklanır.</small>';
    stack.prepend(card);
    const names = ["Kardan adam","İglo","Ren geyiği","Kurt","Kutup tilkisi","Kutup ayısı","Harf"];
    const keys = ["snow","igloo","deer","wolf","fox","bear",""];
    const key = "aurora.portrait.v1";
    const preview = card.querySelector(".portrait-preview");
    const list = card.querySelector(".portrait-list");
    function portrait(i) {
      const icon=document.createElement("span");
      icon.className="north-avatar";
      icon.style.backgroundPosition=(i%3)*50+"% "+Math.floor(i/3)*100+"%";
      icon.setAttribute("aria-hidden","true");
      return icon;
    }
    function paint(i) {
      profile.querySelector(".north-avatar")?.remove();
      profile.classList.toggle("has-portrait",i<6);
      preview.replaceChildren();
      if(i<6){preview.append(portrait(i));profile.append(portrait(i));}
      list.querySelectorAll("button").forEach((b)=>b.setAttribute("aria-pressed",String(b.dataset.icon===keys[i])));
    }
    names.forEach((name,i)=>{
      if(i===1)return;
      const b=document.createElement("button");
      b.type="button";b.title=name;b.setAttribute("aria-label",name);b.dataset.icon=keys[i];
      if(i<6) b.append(portrait(i));
      else {
        const glyph=document.createElement("span");
        glyph.className="portrait-letter";
        glyph.setAttribute("aria-hidden","true");
        glyph.textContent=(profile.querySelector(".profile-initials")?.textContent.trim() || DataStore.getUserSettings()?.name?.trim() || "A").slice(0,1).toLocaleUpperCase("tr");
        b.append(glyph);
      }
      const caption=document.createElement("span");
      caption.textContent=name;
      b.append(caption);
      b.onclick=()=>{
        paint(i);
        try{localStorage.setItem(key,keys[i]);card.querySelector("small").textContent=name+" seçildi.";}
        catch{card.querySelector("small").textContent="Seçim yalnızca bu oturumda geçerli.";}
      };
      if (i === 6) list.prepend(b);
      else list.append(b);
    });
    list.addEventListener("keydown",event=>{
      const target=event.target.closest("button");
      if(!target)return;
      const buttons=Array.from(list.children);
      const i=buttons.indexOf(target);
      const next={ArrowRight:i+1,ArrowLeft:i-1,Home:0,End:buttons.length-1}[event.key];
      if(next===undefined)return;
      event.preventDefault();
      buttons[(next+buttons.length)%buttons.length].focus();
    });
    let i=6;
    try{
      const old=localStorage.getItem(key)||"";
      i=keys.indexOf(old);
      if(i<0||i===1){
        i=["☃️","","🦌","🐺","🦊","🐻‍❄️"].indexOf(old);
        if(i<0||i===1)i=6;
        localStorage.setItem(key,keys[i]);
      }
    }catch{}
    paint(i);
  },
  _lastRoleRenderSig: null,

  init() {
    this.initAvatar();
    const nameInput = $("settingNameInput");
    if (nameInput) {
      nameInput.value = DataStore.getUserSettings().name;
      nameInput.addEventListener("input", (e) => {
        DataStore.updateUserSettings({ name: e.target.value });
        ClockManager.render();
      });
    }

    document.querySelectorAll("#roleSelector .segment-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const role = btn.dataset.role;
        if (!ROLE_LABELS[role]) return;
        DataStore.updateUserSettings({ role });
        this.syncRole();
        Toast.show(`Rol "${ROLE_LABELS[role]}" olarak güncellendi`);
      });
    });

    document.querySelectorAll("#themeSelector .theme-option").forEach((btn) => {
      btn.addEventListener("click", () => ThemeManager.set(btn.dataset.themeChoice));
    });

    this.bindBackupActions();
    if (Router.currentView === "settings") {
      ViewScheduler.dirty.settings = false;
      this.syncRole(true);
    } else {
      ViewScheduler.dirty.settings = true;
    }
  },

  bindBackupActions() {
    $("exportJsonBtn")?.addEventListener("click", () => {
      AuroraApi.backup.exportJson();
      Toast.show("JSON yedek indiriliyor");
    });

    $("exportIcsBtn")?.addEventListener("click", () => {
      AuroraApi.backup.exportIcs();
      Toast.show("Takvim (.ics) dışa aktarılıyor");
    });

    $("importBackupBtn")?.addEventListener("click",()=>$("importJsonInput")?.click());
    const expIcs = $("exportIcsBtn");
    if (expIcs && !$("importIcsInput")) {
      const lbl = document.createElement("button");
      lbl.type="button";
      lbl.className = "btn-soft";
      lbl.style.cursor = "pointer";
      lbl.title = "Google Takvim, Apple Takvim veya okul ders programından (.ics) etkinlikleri içeri aktar";
      lbl.textContent="İçe aktar";
      lbl.setAttribute("aria-label","Takvim içe aktar (.ics)");
      expIcs.insertAdjacentElement("afterend", lbl);
      lbl.insertAdjacentHTML("afterend",'<input type="file" id="importIcsInput" accept=".ics,text/calendar" hidden>');
      lbl.onclick=()=>$("importIcsInput").click();
      $("importIcsInput")?.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (!file) return;
        try {
          const icsText = await file.text();
          const data = await AuroraApi.backup.importIcs(icsText);
          if (!data || !data.ok) throw new Error((data && data.error) || "Takvim içe aktarılamadı");
          await DataStore.syncFromServer();
          const skipTxt = data.skipped ? ` (${data.skipped} tekrar atlandı)` : "";
          Toast.show(`${data.imported} etkinlik takvime aktarıldı${skipTxt}`);
        } catch (err) {
          Toast.show("Takvim içe aktarma hatası: " + err.message);
        }
      });
    }

    $("importJsonInput")?.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const data = await AuroraApi.backup.importJson(parsed);
        if (!data || !data.ok) throw new Error((data && data.error) || "Yedek yüklenemedi");
        await DataStore.syncFromServer();
        Toast.show(`${data.importedItems} kayıt yedekten geri yüklendi`);
      } catch (err) {
        Toast.show("Yedek yükleme hatası: " + err.message);
      }
    });
  },

  syncRole(forceSub = false) {
    const settings = DataStore.getUserSettings();
    const role = settings.role;
    document.querySelectorAll("#roleSelector .segment-btn").forEach((btn) => {
      const sel = btn.dataset.role === role;
      btn.classList.toggle("is-selected", sel);
      btn.setAttribute("aria-checked", String(sel));
    });
    HomeView.renderRoleBadge();
    const sig = JSON.stringify({ role, roleConfig: settings.roleConfig || {} });
    if (forceSub || this._lastRoleRenderSig !== sig) {
      this._lastRoleRenderSig = sig;
      this.renderRoleSubSection();
    }
  },

  renderRoleSubSection() {
    const container = $("roleSubSection");
    if (!container) return;

    const userSettings = DataStore.getUserSettings();
    const role = userSettings.role;
    const roleConfig = userSettings.roleConfig || {};

    if (role === "freelancer") {
      container.innerHTML = "";
      container.classList.add("is-hidden");
      return;
    }

    container.classList.remove("is-hidden");
    if (role === "student") {
      this.renderStudentSubSection(container, roleConfig);
    } else if (role === "employee") {
      this.renderEmployeeSubSection(container, roleConfig);
    }

    if (typeof PastelPicker !== "undefined") {
      PastelPicker.enhanceInputs(container);
    }
  },

  renderStudentSubSection(container, roleConfig) {
    const exams = Array.isArray(roleConfig.exams) ? roleConfig.exams : [];
    container.innerHTML = `
      <div class="role-sub-divider"></div>
      <div class="settings-row-header">
        <span class="settings-label">Sınav tarihleri</span>
        <span class="settings-hint">Sınavların takvimde vurgulanır. Aurora bu günler için izin önermez.</span>
      </div>
      <form id="examAddForm" class="role-sub-form role-sub-form-exam">
        <input type="text" id="examCourseInput" class="field-input role-field-course" placeholder="Ders / Sınav Adı (Örn: İstatistik)" required />
        <select id="examTypeSelect" class="field-input role-field-type" aria-label="Sınav Türü">
          <option value="Vize">Vize</option>
          <option value="Final">Final</option>
        </select>
        <select id="examPrioritySelect" class="field-input role-field-prio" aria-label="Önem Derecesi">${PRIORITY_OPTIONS_HTML}</select>
        <input type="date" id="examStartDateInput" class="field-input role-field-start" aria-label="Başlangıç Tarihi" required />
        <input type="date" id="examEndDateInput" class="field-input role-field-end" aria-label="Bitiş Tarihi (Opsiyonel)" />
        <button type="submit" class="btn-primary role-field-submit">Sınav Ekle</button>
      </form>
      <div id="examItemsList" class="role-sub-list">
        ${exams.length === 0 ? '<p class="placeholder-text" style="margin:4px 0 0;">Kayıtlı sınav bulunmuyor.</p>' : ""}
        ${exams.map((ex) => `
          <div class="role-sub-item">
            <div class="role-sub-item-info">
              <span class="type-pill ${ex.type === "Final" ? "type-pill-event" : "type-pill-note"}">${escapeHtml(ex.type)}</span>
              <strong>${escapeHtml(ex.course)}</strong>
              <span class="note-date-meta">${DateUtils.formatShortTurkish(ex.startDate)}${ex.endDate && ex.endDate !== ex.startDate ? " – " + DateUtils.formatShortTurkish(ex.endDate) : ""}</span>
              ${(ex.priority || 0) > 0 ? renderPriorityBadge(ex.priority) : ""}
            </div>
            <div class="role-sub-item-actions">
              <select class="field-input role-exam-prio-select" data-exam-prio-id="${escapeHtml(ex.id)}" aria-label="Sınav önem derecesi" title="Önem derecesini değiştir">
                <option value="0" ${(Number(ex.priority) || 0) === 0 ? "selected" : ""}>Önem Yok</option>
                <option value="1" ${Number(ex.priority) === 1 ? "selected" : ""}>Düşük</option>
                <option value="2" ${Number(ex.priority) === 2 ? "selected" : ""}>Orta</option>
                <option value="3" ${Number(ex.priority) === 3 ? "selected" : ""}>Kritik</option>
              </select>
              <button type="button" class="icon-action-btn is-danger delete-exam-btn" data-exam-id="${escapeHtml(ex.id)}" title="Sınavı Sil" aria-label="Sil">
              ${ICON_DELETE}
            </button>
            </div>
          </div>
        `).join("")}
      </div>
    `;

    $("examAddForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const course = $("examCourseInput")?.value.trim();
      const type = $("examTypeSelect")?.value || "Vize";
      const startDate = $("examStartDateInput")?.value;
      const endDate = $("examEndDateInput")?.value || "";
      const priority = parseInt($("examPrioritySelect")?.value || "0", 10) || 0;
      if (!course || !startDate) return;

      const newExams = [...exams, {
        id: `exam_${Date.now()}`,
        course,
        type,
        startDate,
        endDate: (endDate && endDate >= startDate) ? endDate : startDate,
        time: "",
        priority,
      }];
      DataStore.updateUserSettings({ roleConfig: { ...roleConfig, exams: newExams } });
      DataStore.syncItemsFromExams(newExams);
      Toast.show(`${type} takvime eklendi`);
    });

    container.querySelectorAll(".role-exam-prio-select").forEach((sel) => {
      sel.addEventListener("change", () => {
        const id = sel.dataset.examPrioId;
        const newPrio = parseInt(sel.value || "0", 10) || 0;
        const newExams = exams.map((x) => (x.id === id ? { ...x, priority: newPrio, priorityManual: newPrio === 0 } : x));
        DataStore.updateUserSettings({ roleConfig: { ...roleConfig, exams: newExams } });
        DataStore.syncItemsFromExams(newExams);
        Toast.show("Sınav önem derecesi güncellendi");
      });
    });

    container.querySelectorAll(".delete-exam-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.examId;
        const newExams = exams.filter((x) => x.id !== id);
        DataStore.updateUserSettings({ roleConfig: { ...roleConfig, exams: newExams } });
        Toast.show("Sınav kaydı silindi");
      });
    });
  },

  renderEmployeeSubSection(container, roleConfig) {
    const shiftMode = roleConfig.shiftMode || "fixed";
    const weeklyOffDays = Array.isArray(roleConfig.weeklyOffDays) && roleConfig.weeklyOffDays.length
      ? roleConfig.weeklyOffDays.map(Number)
      : [0, 6];
    const shiftOffDates = Array.isArray(roleConfig.shiftOffDates) ? roleConfig.shiftOffDates : [];
    const leaveDates = Array.isArray(roleConfig.leaveDates) ? roleConfig.leaveDates : [];

    const weekdays = [
      { dow: 1, label: "Pzt" },
      { dow: 2, label: "Sal" },
      { dow: 3, label: "Çar" },
      { dow: 4, label: "Per" },
      { dow: 5, label: "Cum" },
      { dow: 6, label: "Cmt" },
      { dow: 0, label: "Paz" },
    ];

    let selector = container.querySelector("#shiftModeSelector");
    let bodyEl = container.querySelector("#shiftModeBody");
    if (!selector || !bodyEl) {
      container.innerHTML = `
        <div class="role-sub-divider"></div>
        <div class="settings-row-header">
          <span class="settings-label">Çalışma düzeni</span>
          <span class="settings-hint">Sabit bir program veya değişen vardiyalar seç.</span>
        </div>
        <div class="segmented-control" id="shiftModeSelector" role="radiogroup" aria-label="Çalışma düzeni" style="grid-template-columns: 1fr 1fr; margin-bottom: 8px;">
          <button type="button" class="segment-btn ${shiftMode === "fixed" ? "is-selected" : ""}" role="radio" aria-checked="${shiftMode === "fixed"}" data-shift-mode="fixed">
            Sabit Haftalık Düzen
          </button>
          <button type="button" class="segment-btn ${shiftMode === "shift" ? "is-selected" : ""}" role="radio" aria-checked="${shiftMode === "shift"}" data-shift-mode="shift">
            Vardiyalı / Değişken Düzen
          </button>
        </div>
        <div id="shiftModeBody" class="lg-subpanel-enter"></div>
      `;
      selector = container.querySelector("#shiftModeSelector");
      bodyEl = container.querySelector("#shiftModeBody");
      selector.querySelectorAll(".segment-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          const mode = btn.dataset.shiftMode;
          const latest = DataStore.getUserSettings()?.roleConfig || roleConfig;
          if (latest.shiftMode === mode) return;
          DataStore.updateUserSettings({ roleConfig: { ...latest, shiftMode: mode } });
        });
      });
    } else {
      selector.querySelectorAll(".segment-btn").forEach((btn) => {
        const active = btn.dataset.shiftMode === shiftMode;
        btn.classList.toggle("is-selected", active);
        btn.setAttribute("aria-checked", String(active));
      });
      bodyEl.classList.remove("lg-subpanel-enter");
      void bodyEl.offsetWidth;
      bodyEl.classList.add("lg-subpanel-enter");
    }

    bodyEl.innerHTML = `
      ${shiftMode === "fixed" ? `
        <div class="settings-row-header" style="margin-top: 6px;">
          <span class="settings-label">Haftalık izin günleri</span>
          <span class="settings-hint">Her hafta çalışmadığın günleri seç. İzin önerileri bu günlere göre hazırlanır.</span>
        </div>
        <div class="weekday-chips" id="weeklyOffChips">
          ${weekdays.map((w) => `
            <button type="button" class="weekday-chip ${weeklyOffDays.includes(w.dow) ? "is-selected" : ""}" data-dow="${w.dow}">
              ${w.label}
            </button>
          `).join("")}
        </div>
      ` : `
        <div class="settings-row-header" style="margin-top: 6px;">
          <span class="settings-label">Vardiya değişiklikleri</span>
          <span class="settings-hint">Normal düzeninden farklı çalıştığın veya izinli olduğun günleri ekle.</span>
        </div>
        <form id="shiftDateAddForm" class="role-sub-form role-sub-form-shift">
          <input type="text" id="shiftLabelInput" class="field-input role-field-course" placeholder="Açıklama (Örn: Akşam Vardiyası / Nöbet)" />
          <select id="shiftTypeSelect" class="field-input role-field-type" aria-label="Vardiya Türü">
            <option value="off">Vardiya İzni (Off)</option>
            <option value="work">Çalışma Günü</option>
          </select>
          <select id="shiftPrioritySelect" class="field-input role-field-prio" aria-label="Önem Derecesi">${PRIORITY_OPTIONS_HTML}</select>
          <input type="date" id="shiftDateInput" class="field-input role-field-start" aria-label="Tarih" required />
          <button type="submit" class="btn-primary role-field-submit">Vardiya Ekle</button>
        </form>
        <div class="role-sub-list">
          ${shiftOffDates.length === 0 ? '<p class="placeholder-text" style="margin:4px 0;">Özel vardiya günü eklenmedi.</p>' : ""}
          ${shiftOffDates.map((so) => `
            <div class="role-sub-item">
              <div class="role-sub-item-info">
                <span class="type-pill ${so.type === "work" ? "type-pill-event" : "type-pill-note"}">${so.type === "work" ? "Çalışma" : "İzin"}</span>
                <strong>${DateUtils.formatShortTurkish(so.date)}</strong>
                <span class="note-date-meta">${escapeHtml(so.label || "")}</span>
                ${(so.priority || 0) > 0 ? renderPriorityBadge(so.priority) : ""}
              </div>
              <button type="button" class="icon-action-btn is-danger delete-shift-btn" data-shift-id="${escapeHtml(so.id)}" title="Sil" aria-label="Sil">
                ${ICON_DELETE}
              </button>
            </div>
          `).join("")}
        </div>

        <div class="role-sub-divider" style="margin-top: 12px;"></div>
        <div class="settings-row-header">
          <span class="settings-label">Planladığın izinler</span>
          <span class="settings-hint">İzninin başlangıç ve bitiş tarihlerini seç. Bu günler takviminde görünür.</span>
        </div>
        <form id="leaveAddForm" class="role-sub-form role-sub-form-leave">
          <input type="text" id="leaveTitleInput" class="field-input role-field-course" placeholder="İzin Başlığı (Örn: Yıllık İzin)" required />
          <select id="leavePrioritySelect" class="field-input role-field-prio" aria-label="Önem Derecesi">${PRIORITY_OPTIONS_HTML}</select>
          <input type="date" id="leaveStartDateInput" class="field-input role-field-start" aria-label="Başlangıç Tarihi" required />
          <input type="date" id="leaveEndDateInput" class="field-input role-field-end" aria-label="Bitiş Tarihi" required />
          <button type="submit" class="btn-primary role-field-submit">İzin Ekle</button>
        </form>
        <div class="role-sub-list">
          ${leaveDates.length === 0 ? '<p class="placeholder-text" style="margin:4px 0;">Planlı izin eklenmedi.</p>' : ""}
          ${leaveDates.map((lv) => `
            <div class="role-sub-item">
              <div class="role-sub-item-info">
                <span class="type-pill type-pill-event">Yıllık İzin</span>
                <strong>${escapeHtml(lv.title)}</strong>
                <span class="note-date-meta">${DateUtils.formatShortTurkish(lv.startDate)} – ${DateUtils.formatShortTurkish(lv.endDate)}</span>
                ${(lv.priority || 0) > 0 ? renderPriorityBadge(lv.priority) : ""}
              </div>
              <button type="button" class="icon-action-btn is-danger delete-leave-btn" data-leave-id="${escapeHtml(lv.id)}" title="Sil" aria-label="Sil">
                ${ICON_DELETE}
              </button>
            </div>
          `).join("")}
        </div>
      `}
    `;

    this.bindEmployeeSubEvents(container, roleConfig, weeklyOffDays, shiftOffDates, leaveDates);
  },

  bindEmployeeSubEvents(container, roleConfig, weeklyOffDays, shiftOffDates, leaveDates) {
    // #shiftModeSelector bound once in renderEmployeeSubSection to keep .lg-lens glide

    container.querySelectorAll("#weeklyOffChips .weekday-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const dow = Number(btn.dataset.dow);
        let newWeekly = [...weeklyOffDays];
        if (newWeekly.includes(dow)) newWeekly = newWeekly.filter((d) => d !== dow);
        else newWeekly.push(dow);
        DataStore.updateUserSettings({ roleConfig: { ...roleConfig, weeklyOffDays: newWeekly } });
      });
    });

    $("shiftDateAddForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const date = $("shiftDateInput")?.value;
      const type = $("shiftTypeSelect")?.value || "off";
      const label = $("shiftLabelInput")?.value.trim() || "";
      const priority = parseInt($("shiftPrioritySelect")?.value || "0", 10) || 0;
      if (!date) return;
      const newShiftDates = [...shiftOffDates, { id: `shift_${Date.now()}`, date, type, label, priority }];
      DataStore.updateUserSettings({ roleConfig: { ...roleConfig, shiftOffDates: newShiftDates } });
      Toast.show("Vardiya günü eklendi");
    });

    container.querySelectorAll(".delete-shift-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.shiftId;
        const newShiftDates = shiftOffDates.filter((x) => x.id !== id);
        DataStore.updateUserSettings({ roleConfig: { ...roleConfig, shiftOffDates: newShiftDates } });
        Toast.show("Vardiya kaydı silindi");
      });
    });

    $("leaveAddForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const title = $("leaveTitleInput")?.value.trim();
      const startDate = $("leaveStartDateInput")?.value;
      const endDate = $("leaveEndDateInput")?.value;
      const priority = parseInt($("leavePrioritySelect")?.value || "0", 10) || 0;
      if (!title || !startDate || !endDate) return;
      const newLeaves = [...leaveDates, { id: `leave_${Date.now()}`, title, startDate, endDate, priority }];
      DataStore.updateUserSettings({ roleConfig: { ...roleConfig, leaveDates: newLeaves } });
      Toast.show("Planlı izin eklendi");
    });

    container.querySelectorAll(".delete-leave-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.leaveId;
        const newLeaves = leaveDates.filter((x) => x.id !== id);
        DataStore.updateUserSettings({ roleConfig: { ...roleConfig, leaveDates: newLeaves } });
        Toast.show("İzin kaydı silindi");
      });
    });
  },
};

// ==========================================================================
// Vision AI View (multi-image batch up to 5 images)
// ==========================================================================

const FIXED_NVIDIA_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b";

const AiSettingsEnhancer = {
  apply() {
    const root = $("view-settings");
    if (!root) return;

    // Lock model input to a fixed, uneditable, copyable pill in both Web and Desktop
    const modelCandidates = Array.from(root.querySelectorAll("input, select")).filter((el) => {
      const idn = `${el.id || ""} ${el.name || ""} ${el.placeholder || ""}`.toLowerCase();
      const val = String(el.value || "").toLowerCase();
      return idn.includes("model") || val.includes("nvidia/") || val.includes("nemotron");
    });

    modelCandidates.forEach((el) => {
      if (el.dataset.modelLocked === "1") return;
      el.dataset.modelLocked = "1";
      el.value = FIXED_NVIDIA_MODEL;
      el.readOnly = true;
      el.disabled = true;
      el.style.display = "none";

      const pill = document.createElement("div");
      pill.className = "ai-model-readonly-pill";
      pill.innerHTML = `
        <code title="Model adını seç veya Kopyala’ya bas">${escapeHtml(FIXED_NVIDIA_MODEL)}</code>
        <span class="ai-model-pill-right">
          <button type="button" class="ai-model-copy-btn" title="Model adını kopyala" aria-label="Model adını kopyala">${AURORA_ICONS.copy}<span>Kopyala</span></button>
          <span class="ai-model-lock-badge">Değiştirilemez</span>
        </span>
      `;
      const copyBtn = pill.querySelector(".ai-model-copy-btn");
      copyBtn?.addEventListener("click", async () => {
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            await navigator.clipboard.writeText(FIXED_NVIDIA_MODEL);
          } else {
            const ta = document.createElement("textarea");
            ta.value = FIXED_NVIDIA_MODEL;
            ta.style.position = "fixed";
            ta.style.opacity = "0";
            document.body.appendChild(ta);
            ta.select();
            document.execCommand("copy");
            ta.remove();
          }
          Toast.show("Model adı kopyalandı");
        } catch (_) {
          Toast.show("Kopyalama başarısız — metni seçip Ctrl+C yapabilirsin");
        }
      });
      el.insertAdjacentElement("afterend", pill);
    });

    // Attach API key guidance banner and sync hooks
    const keyInput = Array.from(root.querySelectorAll("input")).find((el) => {
      const idn = `${el.id || ""} ${el.name || ""} ${el.placeholder || ""}`.toLowerCase();
      return idn.includes("apikey") || idn.includes("api_key") || idn.includes("nvapi") || idn.includes("nvidia");
    });

    if (keyInput && !keyInput.dataset.maskUxBound) {
      keyInput.dataset.maskUxBound = "1";
      keyInput.addEventListener("focus", () => {
        if (String(keyInput.value || "").includes("••••")) {
          keyInput.select();
        }
      });
    }

    if (keyInput && !root.querySelector("#auroraAiKeyInfoBanner")) {
      const card = keyInput.closest(".settings-card") || keyInput.parentElement;
      if (card) {
        const banner = document.createElement("div");
        banner.id = "auroraAiKeyInfoBanner";
        banner.className = "ai-key-info-banner";
        banner.innerHTML = `
          Anahtarını <strong>build.nvidia.com</strong> üzerinden alabilirsin. Aurora anahtarını cihazının güvenli anahtar deposunda saklar. Çevrimiçi AI özelliklerini kullandığında ilgili metin, görsel ve plan bilgileri NVIDIA’ya gönderilir.
        `;
        card.appendChild(banner);
      }

      const aiCard = keyInput.closest(".settings-card");
      if (aiCard && !aiCard.dataset.aiWatchBound) {
        aiCard.dataset.aiWatchBound = "1";
        aiCard.addEventListener("click", (e) => {
          if (e.target.closest("button")) {
            setTimeout(() => {
              AiProfileManager.syncStatusFromServer();
              AmbientAiManager.refresh(false);
            }, 900);
            setTimeout(() => AiProfileManager.syncStatusFromServer(), 2600);
          }
        });
      }
    }
  },

  init() {
    this.apply();
    setTimeout(() => this.apply(), 350);
    setTimeout(() => this.apply(), 1200);
  },
};

