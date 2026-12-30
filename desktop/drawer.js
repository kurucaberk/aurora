/**
 * Aurora Desktop — Smart Workspace Drawer (Links, Images, Text, Scratchpad & Pinned Shortcuts)
 */
(() => {
  const ctx = window.__AURORA_DESKTOP_CTX__;
  if (!ctx) return;
  const {
    desktopBridge,
    showToast,
    esc,
    foldTr,
    PluginManager,
    icons: {
      SVG_CLOSE, SVG_SPARKLE, SVG_FOLDER, SVG_FILE, SVG_IMAGE,
      SVG_CLIPBOARD, SVG_COPY, SVG_EDIT, SVG_EXTERNAL, SVG_PIN,
    },
  } = ctx;

  /* Smart Workspace Drawer */
  const WorkspaceDrawer = {
    isOpen: false,
    activeTab: "all", // "all" | "text" | "link" | "image"
    searchQuery: "",
    items: [],
    editingId: "",
    _loaded: false,
    _loading: false,
    _renderedOnce: false,
    _scratchLoaded: false,
    _saveTimer: null,
    _highlightTimer: null,

    _syncGlobalSearch() {
      window.__AURORA_DRAWER_ITEMS__ = this.items;
      window.dispatchEvent(new CustomEvent("aurora:drawerchange"));
    },

    _resolveLocalDateTime(it) {
      let dateStr = "";
      let timeStr = "";
      let sortMs = 0;

      if (it && it.createdAt) {
        const dt = new Date(it.createdAt);
        if (!Number.isNaN(dt.getTime())) {
          sortMs = dt.getTime();
          if (typeof DateUtils !== "undefined") {
            dateStr = DateUtils.toLocalDateStr(dt);
            timeStr = `${DateUtils.pad(dt.getHours())}:${DateUtils.pad(dt.getMinutes())}`;
          } else {
            const p = (n) => String(n).padStart(2, "0");
            dateStr = `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())}`;
            timeStr = `${p(dt.getHours())}:${p(dt.getMinutes())}`;
          }
        }
      }

      if (!dateStr && it && typeof it.createdDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(it.createdDate)) {
        dateStr = it.createdDate;
      }
      if (!timeStr && it && typeof it.createdTime === "string" && /^\d{2}:\d{2}$/.test(it.createdTime)) {
        timeStr = it.createdTime;
      }
      if (!sortMs && dateStr) {
        const parsed = new Date(`${dateStr}T${timeStr || "00:00"}:00`);
        if (!Number.isNaN(parsed.getTime())) sortMs = parsed.getTime();
      }
      return { dateStr, timeStr, sortMs };
    },

    _sortItemsInPlace() {
      this.items.sort((a, b) => this._resolveLocalDateTime(b).sortMs - this._resolveLocalDateTime(a).sortMs);
    },

    mount() {
      if (document.getElementById("auroraWorkspaceDrawer")) return;

      // Hydrate immediately from server preload to avoid first-open network stall
      const preDrawer = typeof AuroraApi !== "undefined" ? AuroraApi.getPreloadedDrawerItems() : null;
      if (Array.isArray(preDrawer)) {
        this.items = preDrawer;
        this._sortItemsInPlace();
        this._loaded = true;
        this._syncGlobalSearch();
      }

      const drawer = document.createElement("aside");
      drawer.id = "auroraWorkspaceDrawer";
      drawer.className = "aurora-workspace-drawer";
      drawer.setAttribute("aria-label", "Karalama");
      drawer.inert = true;
      drawer.setAttribute("aria-hidden", "true");
      drawer.innerHTML = `
        <header class="drawer-header">
          <div class="drawer-title-wrap">
            <span class="drawer-title">Karalama</span>
            <span class="drawer-count-pill" id="drwTotalBadge">0</span>
          </div>
          <button type="button" class="icon-action-btn" id="drawerCloseBtn" aria-label="Kapat" title="Kapat (Esc)">${SVG_CLOSE}</button>
        </header>

        <div class="drawer-top-controls">
          <div class="drawer-search-wrap">
            <svg class="drawer-search-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
            <input type="text" id="drawerSearchInput" class="drawer-search-input" placeholder="Karalamada ara... (Ctrl+F)" />
            <button type="button" id="drawerSearchClearBtn" class="drawer-search-clear is-hidden" aria-label="Temizle">${SVG_CLOSE}</button>
          </div>

          <div class="drawer-tabs drawer-tabs-4" role="tablist">
            <button type="button" class="drawer-tab-btn is-active" data-drawer-tab="all" title="Tümü">
              <span>Tümü</span><span class="drawer-tab-count" id="drwCountAll">0</span>
            </button>
            <button type="button" class="drawer-tab-btn" data-drawer-tab="text" title="Metinler (Ctrl+1)">
              <span>Metin</span><span class="drawer-tab-count" id="drwCountText">0</span>
            </button>
            <button type="button" class="drawer-tab-btn" data-drawer-tab="link" title="Linkler (Ctrl+2)">
              <span>Link</span><span class="drawer-tab-count" id="drwCountLink">0</span>
            </button>
            <button type="button" class="drawer-tab-btn" data-drawer-tab="image" title="Görseller (Ctrl+3)">
              <span>Görsel</span><span class="drawer-tab-count" id="drwCountImage">0</span>
            </button>
          </div>

          <div class="drawer-composer" id="drawerCaptureBox">
            <input type="text" id="drawerTitleInput" class="drawer-composer-title" placeholder="Başlık (isteğe bağlı)" />
            <textarea id="drawerCaptureInput" class="drawer-capture-input" rows="3" placeholder="Yeni metin yaz, link veya görsel yapıştır..."></textarea>
            <input type="file" id="drawerImageFileInput" accept="image/*" class="is-hidden" />
            <div class="drawer-capture-actions">
              <div class="drawer-capture-left">
                <button type="button" class="drawer-mini-btn" id="drawerPickImageBtn" title="Bilgisayardan görsel ekle">${SVG_IMAGE}<span>Görsel</span></button>
                <button type="button" class="drawer-mini-btn" id="drawerSmartPasteBtn" title="${ctx.isMac ? "Panodan Yapıştır (⌘V)" : "Pano Geçmişini Aç (Win+V) veya Panodan Yapıştır"}">${SVG_CLIPBOARD}<span>Pano</span></button>
              </div>
              <button type="button" class="btn-primary drawer-save-btn" id="drawerAddBtn" title="Kaydet (Ctrl+Enter)">Kaydet</button>
            </div>
          </div>
        </div>

        <div class="drawer-body" id="drawerItemsList"></div>

        <details class="drawer-footer-extras" id="drawerExtrasDetails">
          <summary><span class="ui-inline-row">${SVG_PIN}<span>Karalama & Sabit Dosyalar</span></span><span>▾</span></summary>
          <textarea id="drawerScratchInput" class="drawer-scratchpad" placeholder="Hızlı karalama (AuroraKasa/Karalama.md)..."></textarea>
          <div style="display:flex;gap:6px;">
            <button type="button" class="drawer-mini-btn" id="drawerPinFileBtn">+ Dosya</button>
            <button type="button" class="drawer-mini-btn" id="drawerPinFolderBtn">+ Klasör</button>
          </div>
          <div id="drawerPinList" class="drawer-pin-list"></div>
        </details>
      `;
      document.body.appendChild(drawer);

      document.getElementById("tbDrawerBtn")?.addEventListener("click", () => this.toggle());
      document.getElementById("drawerCloseBtn")?.addEventListener("click", () => this.close());

      drawer.querySelectorAll("[data-drawer-tab]").forEach((btn) => {
        btn.addEventListener("click", () => this.setTab(btn.getAttribute("data-drawer-tab")));
      });

      const searchEl = document.getElementById("drawerSearchInput");
      const clearBtn = document.getElementById("drawerSearchClearBtn");
      searchEl?.addEventListener("input", () => {
        this.searchQuery = searchEl.value.trim();
        clearBtn?.classList.toggle("is-hidden", !this.searchQuery);
        this.renderItems();
      });
      clearBtn?.addEventListener("click", () => {
        this.searchQuery = "";
        if (searchEl) searchEl.value = "";
        clearBtn.classList.add("is-hidden");
        this.renderItems();
        searchEl?.focus();
      });

      const titleInp = document.getElementById("drawerTitleInput");
      const capInput = document.getElementById("drawerCaptureInput");
      titleInp?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          capInput?.focus();
        }
      });
      capInput?.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
          e.preventDefault();
          this.submitFromComposer();
        }
      });
      document.getElementById("drawerAddBtn")?.addEventListener("click", () => this.submitFromComposer());

      document.getElementById("drawerSmartPasteBtn")?.addEventListener("click", () => this.openWindowsClipboardHistory());
      document.getElementById("drawerPickImageBtn")?.addEventListener("click", () => {
        document.getElementById("drawerImageFileInput")?.click();
      });
      document.getElementById("drawerImageFileInput")?.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (file) this.saveImageFile(file);
      });

      // Drag-and-drop handler for images, URLs, and plain text
      drawer.addEventListener("dragover", (e) => {
        e.preventDefault();
        drawer.classList.add("is-drag-over");
      });
      drawer.addEventListener("dragleave", () => drawer.classList.remove("is-drag-over"));
      drawer.addEventListener("drop", (e) => {
        e.preventDefault();
        drawer.classList.remove("is-drag-over");
        const file = e.dataTransfer?.files?.[0];
        if (file && file.type.startsWith("image/")) {
          this.saveImageFile(file);
          return;
        }
        const txt = e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text/plain") || "";
        if (txt.trim()) this.savePayload({ text: txt.trim() });
      });

      // Preserve native clipboard shortcuts inside inputs while intercepting pasted images
      document.addEventListener(
        "paste",
        (e) => {
          if (!this.isOpen) return;
          const active = document.activeElement;
          const isEditingField = Boolean(
            active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)
          );
          if (isEditingField && !drawer.contains(active)) return;

          const items = e.clipboardData?.items;
          if (items) {
            for (const it of items) {
              if (it.type && it.type.startsWith("image/")) {
                e.preventDefault();
                e.stopImmediatePropagation();
                const file = it.getAsFile();
                if (file) this.saveImageFile(file);
                return;
              }
            }
          }

          if (isEditingField) return;

          const pastedText = e.clipboardData?.getData("text/plain") || "";
          if (pastedText.trim()) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.savePayload({ text: pastedText.trim() });
          }
        },
        true
      );

      const extrasEl = document.getElementById("drawerExtrasDetails");
      extrasEl?.addEventListener("toggle", () => {
        if (extrasEl.open && !this._scratchLoaded) {
          this._scratchLoaded = true;
          this.loadScratchpad();
          this.renderPins();
        }
      });

      const scratch = document.getElementById("drawerScratchInput");
      scratch?.addEventListener("input", () => {
        clearTimeout(this._saveTimer);
        this._saveTimer = setTimeout(() => desktopBridge()?.saveScratchpad(scratch.value), 350);
      });
      document.getElementById("drawerPinFileBtn")?.addEventListener("click", async () => {
        const res = await desktopBridge()?.pickPinnedItem("file");
        if (res && res.ok) {
          ctx.status.pinnedFiles = res.pinnedFiles || [];
          this.renderPins();
          showToast(`Sabitlendi: ${res.item.name}`);
        }
      });
      document.getElementById("drawerPinFolderBtn")?.addEventListener("click", async () => {
        const res = await desktopBridge()?.pickPinnedItem("folder");
        if (res && res.ok) {
          ctx.status.pinnedFiles = res.pinnedFiles || [];
          this.renderPins();
          showToast(`Sabitlendi: ${res.item.name}`);
        }
      });

      // Dismiss drawer on outside click
      document.addEventListener("mousedown", (e) => {
        if (!this.isOpen) return;
        const target = e.target;
        if (
          drawer.contains(target) ||
          target.closest("#tbDrawerBtn") ||
          target.closest("#drawerLightbox") ||
          target.closest("#toast") ||
          target.closest("#auroraUpdateModalBackdrop")
        ) {
          return;
        }
        this.close();
      });

      // Refresh drawer action buttons when AI status changes
      window.addEventListener("aurora:aistatus", () => {
        if (this._renderedOnce) this.renderItems();
      });

      // Pre-render drawer list during idle time for zero-jank first open
      const warmRender = () => {
        if (this._loaded) {
          this.renderItems();
        } else {
          this.fetchItems(true);
        }
      };
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(warmRender, { timeout: 350 });
      } else {
        setTimeout(warmRender, 120);
      }
    },

    setTab(tab) {
      if (!["all", "text", "link", "image"].includes(tab)) return;
      this.activeTab = tab;
      document.querySelectorAll("[data-drawer-tab]").forEach((b) => {
        b.classList.toggle("is-active", b.getAttribute("data-drawer-tab") === tab);
      });
      this.renderItems();
    },

    async fetchItems(renderNow = true) {
      if (this._loading) return;
      this._loading = true;
      try {
        const data = await AuroraApi.drawer.list();
        if (!data) return;
        this.items = Array.isArray(data.items) ? data.items : [];
        this._sortItemsInPlace();
        this._loaded = true;
        this._syncGlobalSearch();
        if (renderNow) {
          this.renderItems();
        }
      } catch (_) {
      } finally {
        this._loading = false;
      }
    },

    async submitFromComposer() {
      const titleInp = document.getElementById("drawerTitleInput");
      const capInp = document.getElementById("drawerCaptureInput");
      const title = (titleInp?.value || "").trim();
      const text = (capInp?.value || "").trim();
      if (!text && !title) {
        capInp?.focus();
        return;
      }
      if (titleInp) titleInp.value = "";
      if (capInp) capInp.value = "";
      await this.savePayload({ title, text: text || title });
      capInp?.focus();
    },

    async openWindowsClipboardHistory() {
      const inp = document.getElementById("drawerCaptureInput");
      if (inp) inp.focus();
      if (ctx.isMac) {
        await this.pasteFromWindowsClipboard();
        return;
      }
      const api = desktopBridge();
      if (api && typeof api.openWindowsClipboardHistory === "function") {
        const res = await api.openWindowsClipboardHistory();
        if (res && res.ok) return;
      }
      await this.pasteFromWindowsClipboard();
    },

    async pasteFromWindowsClipboard() {
      const api = desktopBridge();
      if (!api || !api.readClipboardSmart) {
        return showToast(ctx.isMac ? "Yapıştırmak için ⌘V kullanabilirsin" : "Yapıştırmak için Ctrl+V kullanabilirsin");
      }
      const res = await api.readClipboardSmart();
      if (!res || !res.ok) return showToast((res && res.error) || "Pano boş");
      if (res.kind === "image" && res.imageDataUrl) {
        await this.savePayload({ imageDataUrl: res.imageDataUrl });
      } else if (res.text) {
        await this.savePayload({ text: res.text });
      }
    },

    saveImageFile(file) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          const title = file.name && !/^image\./i.test(file.name) ? file.name.replace(/\.[^.]+$/, "") : "";
          this.savePayload({ imageDataUrl: reader.result, title });
        }
      };
      reader.readAsDataURL(file);
    },

    async savePayload(payload) {
      try {
        const now = new Date();
        const pad = (n) => String(n).padStart(2, "0");
        const enriched = {
          ...payload,
          createdDate: typeof DateUtils !== "undefined"
            ? DateUtils.toLocalDateStr(now)
            : `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
          createdTime: `${pad(now.getHours())}:${pad(now.getMinutes())}`,
        };
        const data = await AuroraApi.drawer.create(enriched);
        if (!data || !data.item) {
          return showToast((data && data.error) || "Karalamaye eklenemedi");
        }
        const saved = data.item;
        this.items.unshift(saved);
        this._sortItemsInPlace();
        this._loaded = true;
        this._syncGlobalSearch();
        if (this.activeTab !== "all" && this.activeTab !== saved.category) {
          this.setTab(saved.category);
        } else {
          this.renderItems();
        }
        showToast("Karalamaye kaydedildi");

        if (saved.category === "link" && saved._autoTitlePending) {
          setTimeout(() => this.fetchItems(true), 3500);
        }
      } catch (_) {
        showToast("Kaydedilirken bağlantı hatası");
      }
    },

    _matchesSearch(item, qFolded) {
      if (!qFolded) return true;
      const dtInfo = this._resolveLocalDateTime(item);
      const hay = foldTr([
        item.title,
        item.content,
        item.note,
        item.url,
        item.platform,
        dtInfo.dateStr,
        dtInfo.timeStr,
      ].join(" "));
      return qFolded.split(/\s+/).filter(Boolean).every((tok) => hay.includes(tok));
    },

    _formatDateHeader(dateStr) {
      if (!dateStr) return "Tarihsiz";
      if (typeof DateUtils !== "undefined") {
        const today = DateUtils.toLocalDateStr();
        const yest = DateUtils.toLocalDateStr(DateUtils.addDays(new Date(), -1));
        if (dateStr === today) return `Bugün · ${DateUtils.formatFriendlyTurkish(dateStr)}`;
        if (dateStr === yest) return `Dün · ${DateUtils.formatFriendlyTurkish(dateStr)}`;
        return DateUtils.formatShortTurkish(dateStr) || dateStr;
      }
      return dateStr;
    },

    openLightbox(imgUrl, filename, title) {
      document.getElementById("drawerLightbox")?.remove();
      const box = document.createElement("div");
      box.id = "drawerLightbox";
      box.className = "drawer-lightbox";
      box.innerHTML = `
        <img src="${esc(imgUrl)}" alt="${esc(title)}" />
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn-primary" id="lbOpenWinBtn">Windows'ta Aç</button>
          <button type="button" class="btn-soft" id="lbCloseBtn">Kapat (Esc)</button>
        </div>
      `;
      box.addEventListener("click", (e) => {
        if (e.target === box) box.remove();
      });
      box.querySelector("#lbCloseBtn")?.addEventListener("click", () => box.remove());
      box.querySelector("#lbOpenWinBtn")?.addEventListener("click", () => {
        desktopBridge()?.openVaultImage(filename);
      });
      document.body.appendChild(box);
    },

    renderItems() {
      const list = document.getElementById("drawerItemsList");
      if (!list) return;
      this._renderedOnce = true;

      const qFolded = foldTr(this.searchQuery);
      const counts = { all: 0, text: 0, link: 0, image: 0 };
      const filteredActive = [];

      this.items.forEach((it) => {
        if (!this._matchesSearch(it, qFolded)) return;
        counts.all += 1;
        if (it.category in counts) counts[it.category] += 1;
        if (this.activeTab === "all" || it.category === this.activeTab) {
          filteredActive.push(it);
        }
      });

      const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = String(val);
      };
      setTxt("drwTotalBadge", counts.all);
      setTxt("drwCountAll", counts.all);
      setTxt("drwCountText", counts.text);
      setTxt("drwCountLink", counts.link);
      setTxt("drwCountImage", counts.image);

      if (!filteredActive.length) {
        const msg = qFolded
          ? `"${esc(this.searchQuery)}" için eşleşme bulunamadı.`
          : "Karalama boş. Yukarıya metin yazabilir, link ya da görsel ekleyebilirsin.";
        list.innerHTML = `<p class="placeholder-text" style="font-size:12.5px;text-align:center;margin-top:28px;">${msg}</p>`;
        return;
      }

      const byDate = new Map();
      filteredActive.forEach((it) => {
        const dtInfo = this._resolveLocalDateTime(it);
        const d = dtInfo.dateStr || "";
        if (!byDate.has(d)) byDate.set(d, []);
        byDate.get(d).push({ it, dtInfo });
      });

      const sortedDates = Array.from(byDate.keys()).sort((a, b) => b.localeCompare(a));
      const frag = document.createDocumentFragment();
      const catBadges = { text: "Metin", link: "Link", image: "Görsel" };

      sortedDates.forEach((dateStr) => {
        const groupEntries = byDate.get(dateStr) || [];
        const sec = document.createElement("section");
        sec.className = "drawer-date-group";
        sec.innerHTML = `<div class="drawer-date-heading"><span>${esc(this._formatDateHeader(dateStr))}</span><span>${groupEntries.length}</span></div>`;

        groupEntries.forEach(({ it, dtInfo }) => {
          const card = document.createElement("article");
          card.className = "drawer-item-card" + (this.editingId === it.id ? " is-editing" : "");
          card.dataset.drawerId = it.id;
          const imgUrl = it.imageFile ? AuroraApi.drawer.getImageUrl(it.imageFile) : "";
          const badgeLabel = it.category === "link" && it.platform ? it.platform : (catBadges[it.category] || "Kayıt");
          const timeDisplay = dtInfo.timeStr || "";

          if (this.editingId === it.id) {
            const currentBody = it.category === "link" ? (it.note || "") : (it.content || "");
            card.innerHTML = `
              <div class="drawer-edit-form">
                <input type="text" data-ef="title" value="${esc(it.title || "")}" placeholder="Başlık" />
                <textarea data-ef="content" rows="4" placeholder="${it.category === "link" ? "Kısa not..." : "Metin içeriği..."}">${esc(currentBody)}</textarea>
                <div class="drawer-edit-footer">
                  <span class="drawer-edit-hint">Ctrl+Enter kaydet · Esc iptal</span>
                  <div style="display:flex;gap:6px;">
                    <button type="button" class="btn-soft" data-ef-cancel style="padding:5px 10px;font-size:11.5px;">İptal</button>
                    <button type="button" class="btn-primary" data-ef-save style="padding:5px 12px;font-size:11.5px;">Kaydet</button>
                  </div>
                </div>
              </div>
            `;

            const doSave = async () => {
              const title = card.querySelector('[data-ef="title"]')?.value.trim() || it.title;
              const bodyVal = card.querySelector('[data-ef="content"]')?.value ?? "";
              const patch = it.category === "link"
                ? { title, note: bodyVal.trim() }
                : { title, content: bodyVal.trim() };
              try {
                const d = await AuroraApi.drawer.update(it.id, patch);
                const idx = this.items.findIndex((x) => x.id === it.id);
                if (idx >= 0 && d && d.item) this.items[idx] = d.item;
                this.editingId = "";
                this._syncGlobalSearch();
                this.renderItems();
                showToast("Güncellendi");
              } catch (_) {
                showToast("Güncellenemedi");
              }
            };

            card.querySelector("[data-ef-cancel]")?.addEventListener("click", () => {
              this.editingId = "";
              this.renderItems();
            });
            card.querySelector("[data-ef-save]")?.addEventListener("click", doSave);
            card.querySelectorAll("input, textarea").forEach((el) => {
              el.addEventListener("keydown", (e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  doSave();
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  this.editingId = "";
                  this.renderItems();
                }
              });
            });

            requestAnimationFrame(() => {
              const ta = card.querySelector('[data-ef="content"]');
              if (ta) {
                ta.focus();
                ta.selectionStart = ta.selectionEnd = ta.value.length;
              }
            });
          } else {
            const showBody = it.category === "text" && it.content && it.content.trim() !== (it.title || "").trim();
            card.innerHTML = `
              <div class="drawer-item-top">
                <div class="drawer-item-meta">
                  <span class="drawer-plat-badge is-${esc(it.category || "text")}">${esc(badgeLabel)}</span>
                  ${timeDisplay ? `<span class="drawer-time-lbl">${esc(timeDisplay)}</span>` : ""}
                </div>
                <div class="drawer-item-actions">
                  ${it.category === "link" ? `<button type="button" class="icon-action-btn" data-act="open" title="Tarayıcıda Aç">${SVG_EXTERNAL}</button>` : ""}
                  ${it.category === "image" ? `<button type="button" class="icon-action-btn" data-act="vision" title="Görsel AI'a Gönder">${SVG_SPARKLE}</button>` : ""}
                  ${(it.category === "text" || it.category === "link") && window.AuroraAi && window.AuroraAi.isActive() ? `<button type="button" class="icon-action-btn" data-act="ai-convert" title="AI ile Takvime / Notlara Aktar">${SVG_SPARKLE}</button>` : ""}
                  <button type="button" class="icon-action-btn" data-act="copy" title="Kopyala">${SVG_COPY}</button>
                  <button type="button" class="icon-action-btn" data-act="edit" title="Düzenle">${SVG_EDIT}</button>
                  <button type="button" class="icon-action-btn is-danger" data-act="delete" title="Sil">${SVG_CLOSE}</button>
                </div>
              </div>
              <div class="drawer-item-title">${esc(it.title || "Kayıt")}</div>
              ${it.category === "link" && it.url ? `<button type="button" class="drawer-link-url" data-act="open" title="${esc(it.url)}">${esc(it.url)}</button>` : ""}
              ${it.category === "image" && imgUrl ? `<img src="${esc(imgUrl)}" alt="${esc(it.title)}" class="drawer-img-thumb" loading="lazy" decoding="async" />` : ""}
              ${showBody ? `<div class="drawer-text-body">${esc(it.content)}</div>` : ""}
              ${it.note ? `<div class="drawer-item-note">${esc(it.note)}</div>` : ""}
            `;

            if (it.category === "text") {
              card.addEventListener("dblclick", (e) => {
                if (e.target.closest("button")) return;
                this.editingId = it.id;
                this.renderItems();
              });
            }

            card.querySelectorAll('[data-act="open"]').forEach((b) => {
              b.addEventListener("click", () => {
                if (it.url) desktopBridge()?.openExternalUrl(it.url);
              });
            });

            card.querySelector(".drawer-img-thumb")?.addEventListener("click", () => {
              this.openLightbox(imgUrl, it.imageFile, it.title);
            });

            card.querySelector('[data-act="vision"]')?.addEventListener("click", async () => {
              if (!imgUrl) return;
              try {
                const blob = await AuroraApi.drawer.fetchImageBlob(it.imageFile);
                const fr = new FileReader();
                fr.onload = () => {
                  if (typeof fr.result === "string") {
                    this.close();
                    ctx.receiveCapturedScreen(fr.result);
                  }
                };
                fr.readAsDataURL(blob);
              } catch (_) {
                showToast("Görsel AI'a aktarılamadı");
              }
            });

            card.querySelector('[data-act="ai-convert"]')?.addEventListener("click", async (e) => {
              const btn = e.currentTarget;
              if (btn.disabled) return;
              btn.disabled = true;
              showToast("AI ile düzenlenip aktarılıyor...");
              try {
                const d = await AuroraApi.ai.polish({
                  mode: "drawer_to_item",
                  title: it.title || "",
                  content: it.content || it.note || "",
                  url: it.url || "",
                });
                if (!d || !d.ok || !d.item) {
                  showToast((d && d.error) || "Aktarılamadı");
                  return;
                }
                if (typeof DataStore !== "undefined") {
                  const created = DataStore.createItem({ ...d.item, source: "drawer-ai" });
                  showToast(created.date ? `Takvime eklendi: ${created.title}` : `Notlara eklendi: ${created.title}`);
                }
              } catch (_) {
                showToast("Aktarım sırasında bağlantı hatası");
              } finally {
                btn.disabled = false;
              }
            });

            card.querySelector('[data-act="copy"]')?.addEventListener("click", async () => {
              const copyVal = it.category === "link" ? it.url : (it.content || it.title);
              try {
                await navigator.clipboard.writeText(copyVal || "");
                showToast("Kopyalandı");
              } catch (_) {
                showToast("Kopyalanamadı");
              }
            });

            card.querySelector('[data-act="edit"]')?.addEventListener("click", () => {
              this.editingId = it.id;
              this.renderItems();
            });

            card.querySelector('[data-act="delete"]')?.addEventListener("click", async () => {
              try {
                await AuroraApi.drawer.delete(it.id);
                this.items = this.items.filter((x) => x.id !== it.id);
                this._syncGlobalSearch();
                this.renderItems();
                showToast("Silindi");
              } catch (_) {
                showToast("Silinemedi");
              }
            });
          }

          sec.appendChild(card);
        });

        frag.appendChild(sec);
      });

      list.innerHTML = "";
      list.appendChild(frag);
    },

    async loadScratchpad() {
      const api = desktopBridge();
      if (!api || !api.getScratchpad) return;
      const text = await api.getScratchpad();
      const el = document.getElementById("drawerScratchInput");
      if (el && typeof text === "string") el.value = text;
    },

    renderPins() {
      const list = document.getElementById("drawerPinList");
      if (!list) return;
      const pins = Array.isArray(ctx.status.pinnedFiles) ? ctx.status.pinnedFiles : [];
      if (!pins.length) {
        list.innerHTML = `<span style="font-size:11px;color:var(--muted);">Sabitlenmiş dosya/klasör yok.</span>`;
        return;
      }
      list.innerHTML = "";
      pins.forEach((p) => {
        const row = document.createElement("div");
        row.className = "drawer-pin-row";
        row.innerHTML = `
          <button type="button" class="drawer-pin-open" title="${esc(p.path)}">
            <span class="ui-inline-row">${p.isDir ? SVG_FOLDER : SVG_FILE}</span>
            <span class="drawer-pin-name">${esc(p.name)}</span>
          </button>
          <button type="button" class="icon-action-btn is-danger" title="Kaldır">${SVG_CLOSE}</button>
        `;
        row.querySelector(".drawer-pin-open")?.addEventListener("click", async () => {
          const res = await desktopBridge()?.openLocalPath(p.path);
          if (res && !res.ok) showToast(res.error || "Açılamadı");
        });
        row.querySelector(".is-danger")?.addEventListener("click", async () => {
          const res = await desktopBridge()?.removePinnedItem(p.id);
          if (res && res.ok) {
            ctx.status.pinnedFiles = res.pinnedFiles || [];
            this.renderPins();
          }
        });
        list.appendChild(row);
      });
    },

    focusItem(itemId) {
      if (!itemId) return this.open();
      this.searchQuery = "";
      const sEl = document.getElementById("drawerSearchInput");
      if (sEl) sEl.value = "";
      document.getElementById("drawerSearchClearBtn")?.classList.add("is-hidden");
      this.activeTab = "all";
      document.querySelectorAll("[data-drawer-tab]").forEach((b) => {
        b.classList.toggle("is-active", b.getAttribute("data-drawer-tab") === "all");
      });
      this.open({ skipInputFocus: true });
      this.renderItems();

      requestAnimationFrame(() => {
        const list = document.getElementById("drawerItemsList");
        const target = list?.querySelector(`[data-drawer-id="${CSS.escape(itemId)}"]`);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          target.classList.remove("is-search-highlight");
          void target.offsetWidth;
          target.classList.add("is-search-highlight");
          clearTimeout(this._highlightTimer);
          this._highlightTimer = setTimeout(() => target.classList.remove("is-search-highlight"), 2200);
        }
      });
    },

    toggle() {
      if (this.isOpen) this.close();
      else this.open();
    },

    open(opts = {}) {
      PluginManager.closeAll("drawer");
      this.isOpen = true;
      const drawerEl = document.getElementById("auroraWorkspaceDrawer");
      if (drawerEl) drawerEl.inert = false;
      drawerEl?.classList.add("is-open");
      drawerEl?.setAttribute("aria-hidden", "false");
      document.getElementById("tbDrawerBtn")?.classList.add("is-active");
      if (!this._loaded) {
        this.fetchItems(true);
      } else if (!this._renderedOnce) {
        this.renderItems();
      }
      if (!opts.skipInputFocus) {
        setTimeout(() => {
          if (this.isOpen && !this.editingId) {
            document.getElementById("drawerCaptureInput")?.focus({ preventScroll: true });
          }
        }, 75);
      }
    },

    close() {
      this.isOpen = false;
      this.editingId = "";
      const drawerEl = document.getElementById("auroraWorkspaceDrawer");
      if (drawerEl?.contains(document.activeElement)) {
        document.getElementById("tbDrawerBtn")?.focus({ preventScroll: true });
      }
      if (drawerEl) drawerEl.inert = true;
      drawerEl?.classList.remove("is-open");
      drawerEl?.setAttribute("aria-hidden", "true");
      document.getElementById("tbDrawerBtn")?.classList.remove("is-active");
    },
  };

  ctx.WorkspaceDrawer = WorkspaceDrawer;
})();
