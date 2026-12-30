const VisionView = {
  MAX_IMAGES: 5,
  currentImageDataUrl: null,
  currentImages: [],
  queuedImages: [],
  currentHint: "",
  extractedItems: [],

  init() {
    this.bindEvents();
    this.ensureMultiUploadUi();
  },

  ensureMultiUploadUi() {
    const fi = $("visionFileInput");
    const fp = $("vision-page-file-input");
    if (fi) fi.multiple = true;
    if (fp) fp.multiple = true;

    const dropZone = $("visionDropZone");
    if (dropZone && !$("visionLimitPill")) {
      const pill = document.createElement("div");
      pill.id = "visionLimitPill";
      pill.className = "vision-limit-pill";
      pill.innerHTML = `${AURORA_ICONS.image}<span>Tek seferde en fazla ${this.MAX_IMAGES} görsel yükleyebilir veya yapıştırabilirsin</span>`;
      dropZone.appendChild(pill);
    }

    const uploadCard = $("visionUploadCard");
    if (!uploadCard || $("visionMultiQueue")) return;

    const queueBox = document.createElement("div");
    queueBox.id = "visionMultiQueue";
    queueBox.className = "vision-multi-queue is-hidden";
    queueBox.innerHTML = `
      <div class="vision-queue-head">
        <span id="visionQueueTitle">Seçili Görseller (0/${this.MAX_IMAGES})</span>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn-soft" id="visionQueueAddMoreBtn" style="padding:4px 9px;font-size:11.5px;">+ Görsel Ekle</button>
          <button type="button" class="btn-soft" id="visionQueueClearBtn" style="padding:4px 9px;font-size:11.5px;">Temizle</button>
        </div>
      </div>
      <div class="vision-queue-grid" id="visionQueueGrid"></div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
        <span style="font-size:11.5px;color:var(--muted);">En fazla ${this.MAX_IMAGES} görsel birlikte incelenip takvimine hazırlanır.</span>
        <button type="button" class="btn-primary" id="visionAnalyzeQueueBtn" style="padding:8px 15px;font-size:12.5px;">${AURORA_ICONS.sparkle}<span>Görselleri Analiz Et</span></button>
      </div>
    `;
    uploadCard.appendChild(queueBox);

    $("visionQueueAddMoreBtn")?.addEventListener("click", () => {
      ($("vision-page-file-input") || $("visionFileInput"))?.click();
    });
    $("visionQueueClearBtn")?.addEventListener("click", () => {
      this.queuedImages = [];
      this.renderQueue();
    });
    $("visionAnalyzeQueueBtn")?.addEventListener("click", () => this.analyzeQueue());
  },

  renderQueue() {
    this.ensureMultiUploadUi();
    const box = $("visionMultiQueue");
    const title = $("visionQueueTitle");
    const grid = $("visionQueueGrid");
    const analyzeBtn = $("visionAnalyzeQueueBtn");
    const addMoreBtn = $("visionQueueAddMoreBtn");
    if (!box || !grid) return;

    if (!this.queuedImages.length) {
      box.classList.add("is-hidden");
      grid.innerHTML = "";
      return;
    }

    box.classList.remove("is-hidden");
    if (title) title.textContent = `Seçili Görseller (${this.queuedImages.length}/${this.MAX_IMAGES})`;
    if (addMoreBtn) addMoreBtn.disabled = this.queuedImages.length >= this.MAX_IMAGES;
    if (analyzeBtn) {
      analyzeBtn.innerHTML = this.queuedImages.length === 1
        ? `${AURORA_ICONS.sparkle}<span>Görseli Analiz Et</span>`
        : `${AURORA_ICONS.sparkle}<span>${this.queuedImages.length} Görseli Birlikte Analiz Et</span>`;
    }

    grid.innerHTML = "";
    this.queuedImages.forEach((imgObj, idx) => {
      const card = document.createElement("div");
      card.className = "vision-thumb-card";
      card.innerHTML = `
        <img src="${escapeHtml(imgObj.dataUrl)}" alt="${escapeHtml(imgObj.name || "Görsel")}" />
        <button type="button" class="vision-thumb-remove" data-rm-idx="${idx}" title="Kaldır" aria-label="Kaldır">${ICON_CLOSE}</button>
      `;
      card.querySelector(".vision-thumb-remove")?.addEventListener("click", (e) => {
        e.stopPropagation();
        this.queuedImages.splice(idx, 1);
        this.renderQueue();
      });
      grid.appendChild(card);
    });
  },

  bindEvents() {
    if (document.documentElement.dataset.visionBound === "1") return;
    document.documentElement.dataset.visionBound = "1";

    const quickVisionBtn = $("quickPlanVisionBtn");
    const quickFileInput = $("visionFileInput");
    if (quickVisionBtn && quickFileInput && !quickVisionBtn.dataset.bound) {
      quickVisionBtn.dataset.bound = "1";
      quickFileInput.multiple = true;
      quickVisionBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        quickFileInput.click();
      });
    }

    const bindMultiInput = (inp, autoAnalyzeSingle) => {
      if (!inp || inp.dataset.multiBound === "1") return;
      inp.dataset.multiBound = "1";
      inp.multiple = true;
      inp.addEventListener(
        "change",
        (e) => {
          const files = Array.from(e.target.files || []).filter((f) => f && f.type.startsWith("image/"));
          if (!files.length) return;
          e.stopImmediatePropagation();
          e.target.value = "";
          if (files.length === 1 && autoAnalyzeSingle && !this.queuedImages.length) {
            this.handleFileSelect(files[0]);
          } else {
            this.addFilesToQueue(files);
          }
        },
        true
      );
    };
    bindMultiInput($("visionFileInput"), true);
    bindMultiInput($("vision-page-file-input"), false);

    const dropZone = $("visionDropZone");
    if (dropZone && !dropZone.dataset.bound) {
      dropZone.dataset.bound = "1";
      dropZone.addEventListener("dragover", (e) => {
        e.preventDefault();
        dropZone.classList.add("drag-over");
      });
      dropZone.addEventListener("dragleave", () => dropZone.classList.remove("drag-over"));
      dropZone.addEventListener("drop", (e) => {
        e.preventDefault();
        dropZone.classList.remove("drag-over");
        const files = Array.from(e.dataTransfer?.files || []).filter((f) => f && f.type.startsWith("image/"));
        if (!files.length) return;
        this.addFilesToQueue(files);
      });
    }

    if (!document.documentElement.dataset.visionPasteBound) {
      document.documentElement.dataset.visionPasteBound = "1";
      document.addEventListener("paste", (e) => {
        const activeView = document.querySelector(".view.is-active");
        const isVisionView = activeView?.id === "view-vision";
        const isQuickPlanFocused = document.activeElement === $("quickPlanInput");
        if (!isVisionView && !isQuickPlanFocused) return;

        const items = e.clipboardData?.items;
        if (!items) return;

        const pastedFiles = [];
        for (const item of items) {
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (file) pastedFiles.push(file);
          }
        }
        if (!pastedFiles.length) return;
        e.preventDefault();
        if (isQuickPlanFocused && pastedFiles.length === 1 && !this.queuedImages.length) {
          this.handleFileSelect(pastedFiles[0]);
        } else {
          this.addFilesToQueue(pastedFiles);
        }
      });
    }

    $("visionConfirmCloseBtn")?.addEventListener("click", () => this.hideConfirmCard());
    $("visionConfirmCancelBtn")?.addEventListener("click", () => this.hideConfirmCard());
    $("visionConfirmAddBtn")?.addEventListener("click", () => this.addSelectedToCalendar());
    $("visionErrorRetryBtn")?.addEventListener("click", () => this.resetToUpload());
  },

  async addFilesToQueue(files) {
    const activeView = document.querySelector(".view.is-active");
    if (activeView?.id !== "view-vision") {
      Router.navigate("vision");
    }
    this.ensureMultiUploadUi();

    let added = 0;
    for (const file of files) {
      if (this.queuedImages.length >= this.MAX_IMAGES) {
        Toast.show(`En fazla ${this.MAX_IMAGES} görsel eklenebilir`);
        break;
      }
      if (!file || !file.type.startsWith("image/")) continue;
      if (file.size > 10 * 1024 * 1024) {
        Toast.show(`${file.name || "Görsel"} 10 MB'ı aşıyor, atlandı`);
        continue;
      }
      try {
        const dataUrl = await this.compressImage(file, 1280, 0.80);
        this.queuedImages.push({
          id: `vimg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name || `Görsel ${this.queuedImages.length + 1}`,
          dataUrl,
        });
        added += 1;
      } catch (err) {
        console.error("[VisionView] Compression error:", err);
      }
    }

    this.renderQueue();
    if (added > 0) {
      Toast.show(
        this.queuedImages.length >= this.MAX_IMAGES
          ? `${this.MAX_IMAGES}/${this.MAX_IMAGES} görsel hazır — Analiz Et'e tıkla`
          : `${added} görsel eklendi (${this.queuedImages.length}/${this.MAX_IMAGES})`
      );
    }
  },

  async analyzeQueue() {
    if (!this.queuedImages.length) {
      Toast.show("Lütfen en az bir görsel ekleyin");
      return;
    }
    this.currentImages = this.queuedImages.map((x) => x.dataUrl);
    this.currentImageDataUrl = this.currentImages[0] || null;
    const pageHint = $("visionHintInput")?.value.trim() || "";
    const quickHint = $("quickPlanInput")?.value.trim() || "";
    this.currentHint = pageHint || quickHint;
    await this.analyzeImage();
  },

  async handleFileSelect(file) {
    if (!file || !file.type.startsWith("image/")) {
      Toast.show("Lütfen geçerli bir görsel dosyası seçin");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      Toast.show("Dosya boyutu 10 MB'ı aşıyor. Lütfen daha küçük bir görsel seçin.");
      return;
    }

    const activeView = document.querySelector(".view.is-active");
    if (activeView?.id !== "view-vision") {
      Router.navigate("vision");
    }

    this.showLoading("Görsel hazırlanıyor...", "Görsel analiz için optimize ediliyor...");
    try {
      const dataUrl = await this.compressImage(file, 1400, 0.84);
      this.currentImageDataUrl = dataUrl;
      this.currentImages = [dataUrl];
      const pageHint = $("visionHintInput")?.value.trim() || "";
      const quickHint = $("quickPlanInput")?.value.trim() || "";
      this.currentHint = pageHint || quickHint;
      await this.analyzeImage();
    } catch (err) {
      console.error("[VisionView] Compression error:", err);
      this.showError("Görsel işlenirken hata oluştu: " + err.message);
    }
  },

  compressImage(file, maxDim = 1280, quality = 0.82) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(url);
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Görsel yüklenemedi"));
      };
      img.src = url;
    });
  },

  async analyzeImage() {
    const imagesToSend = this.currentImages.length
      ? this.currentImages.slice(0, this.MAX_IMAGES)
      : (this.currentImageDataUrl ? [this.currentImageDataUrl] : []);

    if (!imagesToSend.length) {
      this.showError("Analiz edilecek görsel bulunamadı.");
      return;
    }

    const cnt = imagesToSend.length;
    this.showLoading(
      cnt > 1 ? `${cnt} görsel birlikte analiz ediliyor...` : "Görsel analiz ediliyor...",
      "NVIDIA Vision AI tarih, kalkış saati ve detayları Türkçe olarak çıkarıyor..."
    );
    try {
      const settings = DataStore.getUserSettings();
      const hasKey = Boolean(settings.hasApiKey || (settings.nvidiaApiKey || "").trim());
      if (!hasKey) {
        throw new Error("Görseli incelemek için Ayarlar’da Aurora AI bağlantısını kur.");
      }
      const todayStr = DateUtils.toLocalDateStr();

      const result = await ClassicTasks.ai("vision",{
        imageDataUrls: imagesToSend,
        imageDataUrl: imagesToSend[0],
        hint: this.currentHint,
        context: { today: todayStr },
      });
      if (result.fallback && result.errorReason) {
        throw new Error(result.errorReason);
      }
      this.extractedItems = Array.isArray(result.items) ? result.items : [];
      this.queuedImages = [];
      this.renderQueue();
      this.showConfirmCard(result.summary || "Görsellerden planlar çıkarıldı.");
    } catch (err) {
      if(err===ClassicTasks.cancelled){
        $("visionLoadingCard")?.classList.add("is-hidden");
        this.resetToUpload();
        return;
      }
      console.error("[VisionView] Analysis error:", err);
      this.showError(err.message);
    }
  },

  showLoading(title, text) {
    const uploadCard = $("visionUploadCard");
    const loadingCard = $("visionLoadingCard");
    const confirmCard = $("visionConfirmCard");
    const errorCard = $("visionErrorCard");
    const loadingTitle = $("visionLoadingTitle") || loadingCard?.querySelector(".vision-loading-title");
    const loadingText = $("visionLoadingText");
    uploadCard?.classList.add("is-hidden");
    confirmCard?.classList.add("is-hidden");
    errorCard?.classList.add("is-hidden");
    loadingCard?.classList.remove("is-hidden");
    if (loadingTitle) loadingTitle.textContent = title;
    if (loadingText) loadingText.textContent = text || "";
  },

  showConfirmCard(summary) {
    const uploadCard = $("visionUploadCard");
    const loadingCard = $("visionLoadingCard");
    const confirmCard = $("visionConfirmCard");
    const errorCard = $("visionErrorCard");
    const summaryEl = $("visionConfirmSummary");
    const itemsEl = $("visionConfirmItems");
    uploadCard?.classList.add("is-hidden");
    loadingCard?.classList.add("is-hidden");
    errorCard?.classList.add("is-hidden");
    confirmCard?.classList.remove("is-hidden");

    if (summaryEl) {
      summaryEl.innerHTML = "";
      const imgs = this.currentImages.length
        ? this.currentImages
        : (this.currentImageDataUrl ? [this.currentImageDataUrl] : []);
      if (imgs.length > 1) {
        const gal = document.createElement("div");
        gal.className = "vision-confirm-gallery";
        imgs.forEach((src, i) => {
          const im = document.createElement("img");
          im.src = src;
          im.alt = `Görsel ${i + 1}`;
          gal.appendChild(im);
        });
        summaryEl.appendChild(gal);
      } else if (imgs.length === 1) {
        const img = document.createElement("img");
        img.src = imgs[0];
        img.alt = "Yüklenen görsel önizlemesi";
        img.className = "vision-confirm-preview";
        summaryEl.appendChild(img);
      }
      const txt = document.createElement("div");
      txt.className = "vision-confirm-summary-text";
      txt.textContent = summary;
      summaryEl.appendChild(txt);
    }

    if (itemsEl) this.renderConfirmItems(itemsEl);
  },

  renderConfirmItems(container) {
    container.innerHTML = "";
    if (!this.extractedItems.length) {
      container.innerHTML = `<p class="placeholder-text">Görsellerde takvime eklenebilecek bir plan bulunamadı.</p>`;
      return;
    }

    this.extractedItems.forEach((item, idx) => {
      const priority = Number(item.priority) || 0;
      const div = document.createElement("div");
      div.className = "vision-confirm-item";

      div.innerHTML = `
        <input type="checkbox" class="vision-item-check" data-index="${idx}" checked aria-label="Seç">
        <div class="vision-confirm-item-content">
          <div class="vision-confirm-item-title">
            <input type="text" class="vision-inline-title" data-index="${idx}" value="${escapeHtml(item.title || "Başlıksız")}" aria-label="Başlık" />
            <span class="vision-confirm-item-type ${item.type === "note" ? "note" : "event"}">${item.type === "note" ? "Not" : "Etkinlik"}</span>
            <span class="vision-prio-slot" id="visionPrioSlot-${idx}">${renderPriorityBadge(priority)}</span>
          </div>
          <div class="vision-confirm-edit-row">
            <input type="date" class="vision-inline-date" data-index="${idx}" value="${escapeHtml(item.date || "")}" aria-label="Tarih" />
            <input type="time" class="vision-inline-time" data-index="${idx}" value="${escapeHtml(item.time || "")}" aria-label="Saat" />
            <select class="vision-confirm-item-priority-select" data-index="${idx}" aria-label="Önem derecesi">
              <option value="0" ${priority === 0 ? "selected" : ""}>Önem Yok</option>
              <option value="1" ${priority === 1 ? "selected" : ""}>Düşük</option>
              <option value="2" ${priority === 2 ? "selected" : ""}>Orta</option>
              <option value="3" ${priority === 3 ? "selected" : ""}>Kritik</option>
            </select>
          </div>
          ${item.description ? `<p class="vision-confirm-item-desc">${escapeHtml(item.description)}</p>` : ""}
          <div class="vision-confirm-item-tags" id="visionTags-${idx}"></div>
        </div>
      `;
      container.appendChild(div);

      const tagsEl = $(`visionTags-${idx}`);
      if (tagsEl && Array.isArray(item.tags)) {
        item.tags.slice(0, 2).forEach((t) => {
          const tag = document.createElement("span");
          tag.className = "vision-confirm-item-tag";
          tag.textContent = `#${t}`;
          tagsEl.appendChild(tag);
        });
      }

      div.querySelector(".vision-inline-title")?.addEventListener("input", (e) => {
        this.extractedItems[idx].title = e.target.value;
      });
      div.querySelector(".vision-inline-date")?.addEventListener("change", (e) => {
        this.extractedItems[idx].date = e.target.value;
      });
      div.querySelector(".vision-inline-time")?.addEventListener("change", (e) => {
        this.extractedItems[idx].time = e.target.value;
      });
      div.querySelector(".vision-confirm-item-priority-select")?.addEventListener("change", (e) => {
        const newP = Number(e.target.value) || 0;
        this.extractedItems[idx].priority = newP;
        const slot = $(`visionPrioSlot-${idx}`);
        if (slot) slot.innerHTML = renderPriorityBadge(newP);
      });
    });

    if (typeof PastelPicker !== "undefined") {
      PastelPicker.enhanceInputs(container);
    }
  },

  hideConfirmCard() {
    const confirmCard = $("visionConfirmCard");
    const uploadCard = $("visionUploadCard");
    const fi = $("visionFileInput");
    const fp = $("vision-page-file-input");
    const hintInput = $("visionHintInput");
    confirmCard?.classList.add("is-hidden");
    uploadCard?.classList.remove("is-hidden");
    if (fi) fi.value = "";
    if (fp) fp.value = "";
    if (hintInput) hintInput.value = "";
    this.extractedItems = [];
    this.currentImageDataUrl = null;
    this.currentImages = [];
    this.currentHint = "";
  },

  resetToUpload() {
    const errorCard = $("visionErrorCard");
    const uploadCard = $("visionUploadCard");
    const fi = $("visionFileInput");
    const fp = $("vision-page-file-input");
    errorCard?.classList.add("is-hidden");
    uploadCard?.classList.remove("is-hidden");
    if (fi) fi.value = "";
    if (fp) fp.value = "";
    this.currentImageDataUrl = null;
    this.currentImages = [];
    this.currentHint = "";
    this.extractedItems = [];
    this.renderQueue();
  },

  showError(message) {
    const loadingCard = $("visionLoadingCard");
    const errorCard = $("visionErrorCard");
    const errorText = $("visionErrorText");
    loadingCard?.classList.add("is-hidden");
    errorCard?.classList.remove("is-hidden");
    if (errorText) errorText.textContent = message;
  },

  async addSelectedToCalendar() {
    const checkboxes = document.querySelectorAll(".vision-item-check:checked");
    if (!checkboxes.length) {
      Toast.show("Lütfen en az bir öğe seçin");
      return;
    }
    const selectedIndices = Array.from(checkboxes).map((cb) => Number(cb.dataset.index));
    const itemsToAdd = selectedIndices.map((i) => this.extractedItems[i]).filter(Boolean);
    let addedCount = 0;
    let firstAddedDate = "";

    for (const item of itemsToAdd) {
      const payload = {
        type: item.type || "event",
        title: (item.title || "").trim() || "Görselden Plan",
        content: item.description || "",
        date: item.date || "",
        time: item.time || "",
        tags: Array.isArray(item.tags) ? item.tags.slice(0, 2) : [],
        priority: Number(item.priority) || 0,
        shortLabel: typeof item.shortLabel === "string" ? item.shortLabel : "",
        source: "vision",
      };
      if (!payload.date || !/^\d{4}-\d{2}-\d{2}$/.test(payload.date)) continue;
      DataStore.createItem(payload);
      if (!firstAddedDate) firstAddedDate = payload.date;
      addedCount++;
    }

    if (addedCount > 0) {
      Toast.show(`${addedCount} plan takvime eklendi`);
      this.hideConfirmCard();
      if (firstAddedDate) CalendarView.focusDate(firstAddedDate);
      Router.navigate("calendar");
    } else {
      Toast.show("Eklenebilecek geçerli tarihli plan bulunamadı");
    }
  },

  escapeHtml(str) {
    return escapeHtml(str);
  },
};

// ==========================================================================
// Command Palette (Ctrl+K / Cmd+K) & Global Shortcuts
// ==========================================================================
