/**
 * Aurora — AI Katmanı (NVIDIA NIM) & Sıfır Token Hafıza Motoru
 * - Günlük AI Öneri Kartı (Önbellek, Canlı AI, Akıllı Yerel Fallback)
 * - "AI ile Planla" Hızlı Planlama Desteği
 * - Sıfır-Token Alışkanlık Profili Senkronizasyonu
 * - Ayarlar Sekmesi NVIDIA NIM Entegrasyonu (Race-condition korumalı)
 */

const ALLOWED_AI_TAGS = new Set([
  "tatil", "bilet", "otel", "sınav", "iş", "ders", "hazırlık",
  "seyahat", "rezervasyon", "ulaşım", "alışveriş", "mola", "dinlenme",
  "çalışma", "teslim", "proje", "yaratıcı", "iletişim", "özet", "tekrar",
  "plan", "not", "hatırlatma", "toplantı", "randevu", "sağlık", "spor",
  "eğlence", "aile", "arkadaş", "kişisel", "diğer",
]);

function normalizeAITags(tags, itemType = "event") {
  const fallback = itemType === "note" ? ["not"] : ["plan"];
  if (!Array.isArray(tags)) return fallback;
  const clean = [];
  const seen = new Set();
  for (const t of tags) {
    if (typeof t !== "string") continue;
    let tClean = t.trim().toLowerCase().replace(/^#/, "");
    if (tClean.includes(" ")) tClean = tClean.split(" ")[0];
    if (!tClean || tClean === "ai" || seen.has(tClean)) continue;
    if (ALLOWED_AI_TAGS.has(tClean) && tClean.length <= 12) {
      clean.push(tClean);
      seen.add(tClean);
    }
  }
  return clean.length ? clean.slice(0, 2) : fallback;
}

function escapeAiHtml(str) {
  if (typeof escapeHtml === "function") return escapeHtml(str);
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const AIEngine = {
  habitSyncTimer: null,
  isFetchingDaily: false,
  isPlanning: false,
  _lastHabitProfileSent: null,

  _fixPastDates(actions) {
    const today = DateUtils.toLocalDateStr();
    if (!Array.isArray(actions)) return [];
    return actions.map((act) => {
      if (act && act.date && typeof act.date === "string" && act.date.length >= 10) {
        const cleanDate = act.date.slice(0, 10);
        if (cleanDate < today) {
          const [y, m, d] = cleanDate.split("-");
          const newY = parseInt(y, 10) + 1;
          let day = d;
          if (m === "02" && d === "29" && !DateUtils.parseLocalDate(`${newY}-02-29`)) {
            day = "28";
          }
          let newDate = `${newY}-${m}-${day}`;
          if (!DateUtils.parseLocalDate(newDate) || newDate < today) newDate = today;
          return { ...act, date: newDate };
        }
      }
      return act;
    });
  },

  /* --- 1. Sıfır-Token Alışkanlık Profilini Hesapla ve Senkronize Et --- */
  computeHabitProfile() {
    if (typeof DataStore === "undefined") return null;
    const items = DataStore.getAllItems();
    const tagCount = {};
    const hourSlots = { sabah: 0, ogle: 0, aksam: 0, gece: 0 };
    const todayStr = DateUtils.toLocalDateStr();
    const next7Str = DateUtils.toLocalDateStr(DateUtils.addDays(new Date(), 7));
    let upcoming7DaysCount = 0;

    items.forEach((it) => {
      if (Array.isArray(it.tags)) {
        it.tags.forEach((t) => {
          if (!t) return;
          tagCount[t] = (tagCount[t] || 0) + 1;
        });
      }

      if (it.time && /^\d{2}:\d{2}$/.test(it.time)) {
        const hour = parseInt(it.time.slice(0, 2), 10);
        if (hour >= 6 && hour < 12) hourSlots.sabah++;
        else if (hour >= 12 && hour < 17) hourSlots.ogle++;
        else if (hour >= 17 && hour < 22) hourSlots.aksam++;
        else hourSlots.gece++;
      }

      if (it.date && it.date >= todayStr && it.date <= next7Str && !it.completed) {
        upcoming7DaysCount++;
      }
    });

    const topTags = Object.entries(tagCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([tag]) => tag);

    const slotNames = {
      sabah: "Sabah (06:00 - 12:00)",
      ogle: "Öğleden Sonra (12:00 - 17:00)",
      aksam: "Akşam (17:00 - 22:00)",
      gece: "Gece (22:00 - 06:00)",
    };

    let bestSlot = "sabah";
    let maxSlotCount = -1;
    for (const [slot, count] of Object.entries(hourSlots)) {
      if (count > maxSlotCount) {
        maxSlotCount = count;
        bestSlot = slot;
      }
    }

    return {
      topTags,
      activeHourRange: slotNames[bestSlot] || "Gündüz",
      totalItems: items.length,
      upcoming7DaysCount,
      lastCalculated: new Date().toISOString(),
    };
  },

  scheduleHabitSync() {
    clearTimeout(this.habitSyncTimer);
    this.habitSyncTimer = setTimeout(async () => {
      const profile = this.computeHabitProfile();
      if (!profile) return;
      const profileStr = JSON.stringify(profile);
      if (this._lastHabitProfileSent === profileStr) return;
      try {
        await AuroraApi.habits.update(profile);
        this._lastHabitProfileSent = profileStr;
      } catch (_) {}
    }, 2500);
  },

  /* --- 2. Günlük AI Öneri Kartı --- */
  async fetchDailySuggestion(force = false) {
    try {
      const result = await AuroraApi.ai.getDaily(force);
      if (!result?.data) throw new Error("Günlük öneri alınamadı.");
      return result;
    } catch (e) {
      return {
        cached: false,
        fallback: true,
        errorReason: e.message,
        data: {
          headline: "Günün Planı Hazır",
          suggestion: "Bugünkü yapılacaklarına odaklanarak verimli ve sakin bir gün geçirebilirsin.",
          quickActions: [
            { label: "Günün Odaklanma Saati", title: "Odaklanma Saati", date: DateUtils.toLocalDateStr(), time: "14:00", priority: 2, tags: ["plan"] },
          ],
        },
      };
    }
  },

  _extractActionStems(text) {
    const stop = new Set([
      "ve", "ile", "icin", "bir", "bu", "su", "o", "da", "de", "ta", "te",
      "bugun", "yarin", "oglen", "ogle", "sabah", "aksam", "gece", "saat",
      "gun", "tum", "plan", "not", "etkinlik", "unutma", "yap", "et", "ol",
      "gibi", "kadar", "sonra", "once", "olan", "var", "yok",
    ]);
    const folded =
      typeof DateTimeParser !== "undefined" && DateTimeParser.normalize
        ? DateTimeParser.normalize(text)
        : String(text || "").toLowerCase();
    const words = folded.match(/[a-z0-9]+/g) || [];
    const stems = new Set();
    for (const w of words) {
      if (w.length < 3 || stop.has(w) || /^\d+$/.test(w)) continue;
      stems.add(w.length >= 5 ? w.slice(0, 5) : w);
    }
    return stems;
  },

  _findMatchingExistingItem(action) {
    if (!action || typeof DataStore === "undefined") return null;
    const actDate = typeof action.date === "string" ? action.date.trim().slice(0, 10) : "";
    const actTime = typeof action.time === "string" ? action.time.trim().slice(0, 5) : "";

    if (action.existingItemId) {
      const byId = DataStore.getItemById(action.existingItemId);
      if (byId && !byId.completed) {
        const sameDate = !actDate || !byId.date || actDate === byId.date;
        if (sameDate) return byId;
      }
    }

    const actStems = this._extractActionStems(`${action.label || ""} ${action.title || ""}`);
    if (!actStems.size) return null;

    let best = null;
    let bestScore = 0;
    for (const it of DataStore.getAllItems()) {
      if (it.completed) continue;
      // Farklı günlerdeki benzer başlıklı kayıtlar (ör. Cuma / Cumartesi / Pazar) ASLA aynı kayıt sayılmaz
      if (actDate && it.date && actDate !== it.date) continue;
      // Aynı günde farklı saatli kayıtlar da çakışma sayılmaz
      if (actTime && it.time && actTime !== it.time) continue;

      const itStems = this._extractActionStems(`${it.title || ""} ${it.content || ""}`);
      if (!itStems.size) continue;
      let overlap = 0;
      let hasLongMatch = false;
      for (const s of actStems) {
        if (itStems.has(s)) {
          overlap++;
          if (s.length >= 5) hasLongMatch = true;
        }
      }
      if (!overlap) continue;
      const ratio = overlap / actStems.size;
      const strongSingle = actStems.size <= 2 && ratio >= 0.5 && hasLongMatch;
      if (overlap >= 2 || strongSingle) {
        const score = overlap + ratio;
        if (score > bestScore) {
          bestScore = score;
          best = it;
        }
      }
    }
    return best;
  },

  async renderDailyCard(force = false) {
    const container = $("homeAiContainer");
    if (!container) return;
    if (Router.currentView !== "home") {
      this._dailyPending = true;
      this._dailyForce = this._dailyForce || force;
      return;
    }
    if (this.isFetchingDaily) return;
    this.isFetchingDaily = true;

    // Keep the previous suggestion readable while the next one is prepared.
    container.setAttribute("aria-busy","true");
    const previous = container.querySelector("article.ai-daily-card");
    const waiting = setTimeout(() => {
      if (previous || Router.currentView !== "home") return;
      container.innerHTML = '<div class="ai-daily-card is-loading" role="status">Günün önerisi hazırlanıyor…</div>';
    }, 240);
    let res;
    try {
      res = await this.fetchDailySuggestion(force);
      clearTimeout(waiting);
      const card = container.querySelector(".ai-daily-card");
      if (card?.animate && Router.currentView === "home" && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const fade = card.animate([{opacity:1},{opacity:0}],{duration:135,fill:"forwards"});
        await fade.finished.catch(()=>{});
        fade.cancel();
      }
    } finally {
      clearTimeout(waiting);
      container.removeAttribute("aria-busy");
      this.isFetchingDaily = false;
    }

    if (Router.currentView !== "home") {
      this._dailyResult = res;
      return;
    }
    this.paintDailyCard(res);
  },

  paintDailyCard(res) {
    const container = $("homeAiContainer");
    if (!container) return;
    const restoreFocus = document.activeElement?.id === "aiRefreshBtn";
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      container.animate?.([{opacity:0,transform:"translateY(3px)"},{opacity:1,transform:"none"}],{duration:260,easing:"ease-out"});
    }
    const data = res?.data || {};
    const quickActions = this._fixPastDates(Array.isArray(data.quickActions) ? data.quickActions : []);
    const matchedItems = quickActions.map((act) => this._findMatchingExistingItem(act));
    const errorReason = res.fallback && res.errorReason
      ? `<p class="ai-error-reason">${escapeAiHtml(res.errorReason)}</p>`
      : "";

    const plusSvg = `<svg class="ai-action-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><line x1="12" y1="8" x2="12" y2="16"></line><line x1="8" y1="12" x2="16" y2="12"></line></svg>`;
    const openSvg = `<svg class="ai-action-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg>`;

    container.innerHTML = `
      <article class="ai-daily-card">
        <div class="ai-daily-header">
          <div class="card-title-group">
            <span class="ai-sparkle-icon" aria-hidden="true">✨</span>
            <h2 class="card-title">Günlük AI Önerisi</h2>
          </div>
          <button type="button" class="btn-ghost icon-action-btn ai-refresh-btn" id="aiRefreshBtn" title="Öneriyi yenile" aria-label="Yenile">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <polyline points="23 4 23 10 17 10"></polyline>
              <polyline points="1 20 1 14 7 14"></polyline>
              <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
            </svg>
          </button>
        </div>

        <div class="ai-daily-body">
          <strong class="ai-daily-headline">${escapeAiHtml(data.headline || "Günün Odak Noktası")}</strong>
          <p class="ai-daily-suggestion">${escapeAiHtml(data.suggestion || "")}</p>
        </div>

        ${quickActions.length ? `
          <div class="ai-daily-actions">
            ${quickActions.map((act, i) => {
              const existing = matchedItems[i];
              const priorityHtml = typeof renderPriorityBadge === "function" ? renderPriorityBadge(act.priority) : "";
              const tip = existing ? "Bu kayıt zaten takviminde — görmek için tıkla" : "Takvime yeni etkinlik olarak ekle";
              return `
                <button type="button" class="btn-soft ai-action-btn${existing ? " is-existing" : ""}" data-action-index="${i}" title="${tip}">
                  ${existing ? openSvg : plusSvg}
                  <span>${escapeAiHtml(act.label)}</span>
                  ${priorityHtml}
                </button>
              `;
            }).join("")}
          </div>
        ` : ""}
        ${errorReason}
      </article>
    `;

    $("aiRefreshBtn")?.addEventListener("click", () => {
      this.renderDailyCard(true);
    });

    if (restoreFocus) $("aiRefreshBtn")?.focus({preventScroll:true});
    container.querySelectorAll(".ai-action-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.actionIndex);
        const action = quickActions[idx];
        if (!action) return;

        const existing = this._findMatchingExistingItem(action);
        if (existing) {
          if (existing.date) {
            CalendarView.focusDate(existing.date);
            Router.navigate("calendar");
          } else {
            Router.navigate("notes");
            NotesView.loadForEdit(existing.id);
          }
          Toast.show("Kayıt zaten mevcut — takvimde açıldı");
          return;
        }

        const priority = [0, 1, 2, 3].includes(Number(action.priority)) ? Number(action.priority) : 0;
        const tags = normalizeAITags(action.tags, "event");

        DataStore.createItem({
          type: "event",
          title: action.title,
          content: action.content || "",
          date: action.date || DateUtils.toLocalDateStr(),
          time: action.time || "",
          tags,
          priority,
          shortLabel: action.shortLabel || "",
          source: "ai_daily",
        });
        Toast.show(`"${action.label}" Takvim'e eklendi`);
        btn.classList.add("is-added");
        btn.disabled = true;
      });
    });
  },

  /* --- 3. "AI ile Planla" Butonu ve Çıktı Kutusu --- */
  bindQuickPlanAI() {
    const aiBtn = $("quickPlanAiBtn");
    const input = $("quickPlanInput");
    const planBox = $("aiPlanBox");
    if (!aiBtn || !input || !planBox) return;

    aiBtn.addEventListener("click", async () => {
      const text = input.value.trim();
      if (!text) {
        Toast.show("Lütfen önce planlamak istediğin konuyu yaz");
        input.focus();
        return;
      }

      if (this.isPlanning) return;
      this.isPlanning = true;

      planBox.classList.remove("is-hidden");
      planBox.innerHTML = `
        <div class="ai-plan-loading">
          <span class="ai-sparkle-icon rotating">✨</span>
          <span>Aurora AI planını yapılandırıyor...</span>
        </div>
      `;

      const settings = DataStore.getUserSettings();
      const nowDt = new Date();
      const isDateIgnored = Boolean(document.querySelector("#quickPlanDetectedHint .detect-prompt.is-ignored"));
      const localParsed = (!isDateIgnored && typeof DateTimeParser !== "undefined")
        ? DateTimeParser.extract(text)
        : { date: "", time: "" };
      const context = {
        today: DateUtils.toLocalDateStr(nowDt),
        nowTime: `${DateUtils.pad(nowDt.getHours())}:${DateUtils.pad(nowDt.getMinutes())}`,
        detectedDate: localParsed.date || "",
        detectedTime: localParsed.time || "",
        role: settings.role,
        roleConfig: settings.roleConfig || {},
      };

      try {
        const result = await AuroraApi.ai.plan({ prompt: text, context });

        const summary = result.summary || "Plan hazırlandı.";
        const actions = this._fixPastDates(Array.isArray(result.actions) ? result.actions : []);
        const errorReason = result.fallback && result.errorReason
          ? `<p class="ai-plan-error-reason">${escapeAiHtml(result.errorReason)}</p>`
          : "";

        planBox.innerHTML = `
          <div class="ai-plan-card">
            <div class="ai-plan-header">
              <div class="card-title-group">
                <span class="ai-sparkle-icon">✨</span>
                <strong>Aurora AI Plan Önerisi</strong>
                ${result.fallback ? '<span class="ai-badge is-local">Yerel Mod</span>' : '<span class="ai-badge is-live">Canlı</span>'}
              </div>
              <button type="button" class="btn-ghost icon-action-btn" id="aiPlanCloseBtn" title="Kapat">✕</button>
            </div>
            <p class="ai-plan-summary">${escapeAiHtml(summary)}</p>
            ${actions.length ? `
              <div class="ai-plan-actions-list">
                ${actions.map((act, i) => {
                  const prioHtml = typeof renderPriorityBadge === "function" ? renderPriorityBadge(act.priority) : "";
                  return `
                    <div class="ai-plan-item">
                      <div class="ai-plan-item-info">
                        <span class="type-pill ${act.type === "event" ? "type-pill-event" : "type-pill-note"}">${act.type === "event" ? "Etkinlik" : "Not"}</span>
                        <strong>${escapeAiHtml(act.title)}</strong>
                        ${prioHtml}
                        <span class="note-date-meta">${act.date ? DateUtils.formatShortTurkish(act.date) : ""}${act.time ? " • " + escapeAiHtml(act.time) : ""}</span>
                      </div>
                      <button type="button" class="btn-soft ai-plan-add-btn" data-action-index="${i}">
                        + Takvime Ekle
                      </button>
                    </div>
                  `;
                }).join("")}
              </div>
            ` : '<p class="placeholder-text">Eklenebilecek yapılandırılmış adım üretilmedi.</p>'}
            ${errorReason}
          </div>
        `;

        $("aiPlanCloseBtn")?.addEventListener("click", () => {
          planBox.classList.add("is-hidden");
          planBox.innerHTML = "";
        });

        planBox.querySelectorAll(".ai-plan-add-btn").forEach((btn) => {
          btn.addEventListener("click", () => {
            const idx = Number(btn.dataset.actionIndex);
            const act = actions[idx];
            if (!act) return;

            const priority = [0, 1, 2, 3].includes(Number(act.priority)) ? Number(act.priority) : 0;
            const actType = act.type === "note" ? "note" : "event";
            const tags = normalizeAITags(act.tags, actType);

            DataStore.createItem({
              type: actType,
              title: act.title,
              content: act.content || "",
              date: act.date || DateUtils.toLocalDateStr(),
              time: act.time || "",
              tags,
              priority,
              shortLabel: act.shortLabel || "",
              source: "ai_plan",
            });
            Toast.show(`"${act.title}" Takvim'e eklendi`);
            btn.textContent = "✓ Eklendi";
            btn.disabled = true;
          });
        });
      } catch (e) {
        const msg = e instanceof TypeError && e.message.includes("fetch")
          ? "Aurora arka ucuna ulaşılamadı. Lütfen tekrar dene."
          : "AI servisine ulaşılamadı. Normal planla butonunu kullanabilirsin.";
        planBox.innerHTML = `
          <div class="ai-plan-card">
            <p class="placeholder-text" style="color:var(--danger);">${escapeAiHtml(msg)}</p>
          </div>
        `;
      } finally {
        this.isPlanning = false;
      }
    });
  },

  /* --- 4. Ayarlar Sekmesi NVIDIA NIM Entegrasyonu --- */
  initSettingsAI() {
    const keyInput = $("nvidiaApiKeyInput");
    const modelInput = $("nvidiaModelInput");
    const saveBtn = $("saveAiSettingsBtn");
    const testBtn = $("testAiConnectionBtn");
    const testResult = $("aiTestResult");
    const toggleEye = $("toggleApiKeyVisibility");
    const statusNote = $("aiStatusNote");
    if (!keyInput || !saveBtn) return;

    const settings = DataStore.getUserSettings();
    if (settings.nvidiaApiKey) keyInput.value = settings.nvidiaApiKey;
    if (settings.nvidiaModel && modelInput) modelInput.value = settings.nvidiaModel;

    const updateStatus = () => {
      const hasKey = Boolean(keyInput.value.trim());
      if (statusNote) {
        statusNote.textContent = hasKey
          ? "✓ NVIDIA NIM API anahtarı tanımlı. Canlı AI önerileri ve Görsel AI aktiftir."
          : "API anahtarı girilmediğinde akıllı yerel mod devrededir.";
        statusNote.style.color = hasKey ? "var(--secondary)" : "var(--muted)";
      }
    };
    updateStatus();

    toggleEye?.addEventListener("click", () => {
      const isPass = keyInput.type === "password";
      keyInput.type = isPass ? "text" : "password";
      toggleEye.classList.toggle("is-active", isPass);
    });

    saveBtn.addEventListener("click", async () => {
      const apiKey = keyInput.value.trim();
      const model = (modelInput?.value || "").trim() || "nvidia/nemotron-3.5-super-vl-120b-a12b";
      saveBtn.disabled = true;
      try {
        await DataStore.whenWritesSettled();
        const saved = await DataStore._enqueueWrite(() => AuroraApi.settings.update({
          nvidiaApiKey: apiKey, nvidiaModel: model
        }));
        if (!saved?.userSettings || Boolean(saved.userSettings.hasApiKey) !== Boolean(apiKey)) {
          Toast.show("Anahtar kaydedilemedi. Sistem anahtarlığını kontrol et.");
          return;
        }
        const {nvidiaApiKey, hasApiKey, aiKeyVerified, nvidiaModel} = saved.userSettings;
        Object.assign(DataStore.getUserSettings(), {nvidiaApiKey, hasApiKey, aiKeyVerified, nvidiaModel});
        keyInput.value = nvidiaApiKey || "";
        DataStore._notify("settings", ["nvidiaApiKey","hasApiKey","aiKeyVerified"]);
        Toast.show("NVIDIA AI ayarları kaydedildi");
        updateStatus();
        this.renderDailyCard(true);
      } finally {
        saveBtn.disabled = false;
      }
    });

    testBtn?.addEventListener("click", async () => {
      if (!testBtn || !testResult) return;
      testBtn.disabled = true;
      testBtn.textContent = "Test ediliyor...";
      testResult.style.display = "none";
      testResult.innerHTML = "";

      try {
        const data = await AuroraApi.ai.test({
          nvidiaApiKey: keyInput.value.trim(),
          nvidiaModel: (modelInput?.value || "").trim(),
        });
        testResult.style.display = "block";
        if (data.ok) {
          testResult.innerHTML = `<span style="color:var(--secondary);">✓ Başarılı</span> • Model: ${escapeAiHtml(data.model)} • Gecikme: ${escapeAiHtml(data.latencyMs)}ms • Yanıt: ${escapeAiHtml(data.response)}`;
          testResult.style.color = "var(--secondary)";
        } else {
          testResult.innerHTML = `<span style="color:var(--danger);">✗ Hata</span> • ${escapeAiHtml(data.error)}`;
          testResult.style.color = "var(--danger)";
        }
      } catch (e) {
        testResult.style.display = "block";
        testResult.innerHTML = `<span style="color:var(--danger);">✗ Hata</span> • ${escapeAiHtml(e.message)}`;
        testResult.style.color = "var(--danger)";
      } finally {
        testBtn.disabled = false;
        testBtn.textContent = "Bağlantıyı Test Et";
      }
    });
  },

  /* --- 5. Başlatıcı --- */
  init() {
    this.initSettingsAI();
    window.addEventListener("aurora:viewchange", () => {
      if (Router.currentView !== "home") return;
      if (this._dailyPending) {
        const force = Boolean(this._dailyForce);
        this._dailyPending = this._dailyForce = false;
        this._dailyResult = null;
        this.renderDailyCard(force);
      } else if (this._dailyResult) {
        this.paintDailyCard(this._dailyResult);
        this._dailyResult = null;
      }
    });
    this.renderDailyCard();
    this.bindQuickPlanAI();
    this.scheduleHabitSync();

    if (typeof DataStore !== "undefined") {
      DataStore.subscribe((_, type) => {
        if (type === "items") {
          this.scheduleHabitSync();
        } else if (type === "settings") {
          const s = DataStore.getUserSettings();
          const keyEl = $("nvidiaApiKeyInput");
          if (keyEl && s.nvidiaApiKey !== undefined && document.activeElement !== keyEl) {
            keyEl.value = s.nvidiaApiKey;
          }
          const modelEl = $("nvidiaModelInput");
          if (modelEl && s.nvidiaModel && document.activeElement !== modelEl) {
            modelEl.value = s.nvidiaModel;
          }
        }
      });
    }
  },
};

document.addEventListener("change", (e) => {
  if (e.target && (e.target.id === "vision-page-file-input" || e.target.id === "visionFileInput")) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    e.target.value = "";
    if (typeof VisionView !== "undefined" && VisionView.handleFileSelect) {
      VisionView.handleFileSelect(file);
    }
  }
});

document.addEventListener("DOMContentLoaded", () => {
  try {
    AIEngine.init();
  } catch (e) {
    console.error("[INIT ERROR] AIEngine:", e);
  }
});