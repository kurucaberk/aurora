const NotesView = {
  query: "",
  searchCache: new WeakMap(),
  activeFilters: new Set(["all"]),
  hideCompleted: false,
  editingId: null,
  _dismissedDetectSig: "",
  _lastDetected: null,
  _lastRenderSig: "",
  _gridDelegated: false,

  init() {
    this.bindEditor();
    this.bindToolbar();
    this.bindGridDelegation();
    if (Router.currentView === "notes") {
      ViewScheduler.dirty.notes = false;
      this.render();
    } else {
      ViewScheduler.dirty.notes = true;
    }
  },

  // Track the last card instead of reading layout on every scroll.
  queueBatch(batch, tail) {
    if (!window.IntersectionObserver || !tail) {
      this._batches.push(batch);
      this.resumeBatches();
      return;
    }
    if (!this._nearEnd) {
      this._nearEnd = new IntersectionObserver(entries => {
        for (const entry of entries) {
          const next = this._pendingCards.get(entry.target);
          if (!next || !entry.isIntersecting) continue;
          this._nearEnd.unobserve(entry.target);
          this._pendingCards.delete(entry.target);
          this._batches.push(next);
        }
        this.resumeBatches();
      }, {rootMargin: "650px 0px"});
    }
    this._pendingCards.set(tail, batch);
    this._nearEnd.observe(tail);
  },

  resumeBatches() {
    if (this._batchFrame || !this._batches?.length || Router.currentView !== "notes") return;
    this._batchFrame = requestAnimationFrame(() => {
      this._batchFrame = 0;
      if (Router.currentView !== "notes" || !this._batches.length) return;
      const batch = this._batches.shift();
      const start = performance.now();
      const frag = document.createDocumentFragment();
      do {
        frag.appendChild(batch.card(batch.items[batch.i++], batch.past));
      } while (batch.i < batch.items.length && performance.now() - start < 4 && frag.childElementCount < 9);
      const tail = frag.lastElementChild;
      batch.host.insertBefore(frag, batch.before);
      if (batch.i < batch.items.length) this.queueBatch(batch, tail);
      this.resumeBatches();
    });
  },

  bindGridDelegation() {
    const grid = $("notesGrid");
    if (!grid || this._gridDelegated) return;
    this._gridDelegated = true;
    grid.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-note-act]");
      if (!btn) return;
      const act = btn.dataset.noteAct;
      const id = btn.dataset.noteId || "";
      if (act === "cal") {
        const dateStr = btn.dataset.noteDate || "";
        if (dateStr) {
          CalendarView.focusDate(dateStr);
          Router.navigate("calendar");
        }
      } else if (act === "edit" && id) {
        this.loadForEdit(id);
      } else if (act === "delete" && id) {
        if (this.editingId === id) this.resetEditor();
        DataStore.deleteItem(id);
        Toast.show("Kayıt silindi");
      }
    });
  },

  _computeAutoDetection() {
    const rawTitle = $("noteTitleInput")?.value || "";
    const rawContent = $("noteContentInput")?.value || "";
    const manualDate = $("noteDateInput")?.value || "";
    const manualTime = $("noteTimeInput")?.value || "";

    const dtTitle = DateTimeParser.extract(rawTitle);
    const dtContent = DateTimeParser.extract(rawContent);

    const detectedDate = !manualDate ? (dtTitle.date || dtContent.date) : "";
    const detectedTime = !manualTime ? (dtTitle.time || dtContent.time) : "";

    return {
      date: detectedDate,
      time: detectedTime,
      dtTitle,
      dtContent,
      signature: `${detectedDate}|${detectedTime}`,
    };
  },

  _applyDetectedToInputs(det) {
    if (!det) return;
    const dateEl = $("noteDateInput");
    const timeEl = $("noteTimeInput");
    const titleEl = $("noteTitleInput");
    const contentEl = $("noteContentInput");

    if (det.date && dateEl && !dateEl.value) dateEl.value = det.date;
    if (det.time && timeEl && !timeEl.value) timeEl.value = det.time;

    const cleanField = (el, parsed, useDate, useTime) => {
      if (!el || !el.value.trim()) return;
      if (useDate && useTime) el.value = parsed.cleanText;
      else if (useDate) el.value = parsed.cleanDateOnly;
      else if (useTime) el.value = parsed.cleanTimeOnly;
    };

    cleanField(titleEl, det.dtTitle, Boolean(det.date && det.dtTitle.date), Boolean(det.time && det.dtTitle.time));
    cleanField(contentEl, det.dtContent, Boolean(det.date && det.dtContent.date), Boolean(det.time && det.dtContent.time));
  },

  updatePreview() {
    const badge = $("noteAutoDetectedBadge");
    if (!badge) return;
    const det = this._computeAutoDetection();
    this._lastDetected = det;

    if (!det.date && !det.time) {
      this._dismissedDetectSig = "";
      badge.innerHTML = "";
      badge.classList.add("is-hidden");
      return;
    }

    if (this._dismissedDetectSig && this._dismissedDetectSig !== det.signature) {
      this._dismissedDetectSig = "";
    }

    const parts = [];
    if (det.date) parts.push(DateUtils.formatFriendlyTurkish(det.date));
    if (det.time) parts.push(det.time);
    const label = parts.join(" ");

    badge.classList.remove("is-hidden");
    if (this._dismissedDetectSig === det.signature) {
      badge.innerHTML = `
        <span class="detect-prompt is-ignored">
          <span class="detect-question">Tarih uygulanmayacak</span>
          <button type="button" class="detect-chip" data-note-detect="apply">${AURORA_ICONS.undo}<span>${escapeHtml(label)} uygula</span></button>
        </span>
      `;
    } else {
      badge.innerHTML = `
        <span class="detect-prompt">
          <span class="detect-question">${escapeHtml(label)} mı?</span>
          <button type="button" class="detect-chip is-selected" data-note-detect="apply" title="Tarih ve saati uygula, metinden temizle">${ICON_CHECK}<span>Evet</span></button>
          <button type="button" class="detect-chip" data-note-detect="ignore" title="Tarih/saat uygulama, metin olduğu gibi kalsın">${ICON_CLOSE}<span>Hayır</span></button>
        </span>
      `;
    }
  },

  resetEditor() {
    this.editingId = null;
    this._dismissedDetectSig = "";
    this._lastDetected = null;
    ["noteEditId", "noteTitleInput", "noteContentInput", "noteDateInput", "noteTimeInput", "noteTagsInput", "notePriorityInput"].forEach((id) => {
      const el = $(id);
      if (el) el.value = "";
    });
    const prioEl = $("notePriorityInput");
    if (prioEl) prioEl.value = "0";
    const titleEl = $("noteFormTitle");
    if (titleEl) titleEl.textContent = "Yeni Not Oluştur";
    const submitEl = $("noteSubmitBtn");
    if (submitEl) submitEl.textContent = "Notu Kaydet";
    const cancelEl = $("noteCancelEditBtn");
    if (cancelEl) cancelEl.classList.add("is-hidden");
    this.updatePreview();
  },

  loadForEdit(id) {
    const item = DataStore.getItemById(id);
    if (!item) return;
    this.editingId = item.id;
    this._dismissedDetectSig = "";
    if ($("noteEditId")) $("noteEditId").value = item.id;
    if ($("noteTitleInput")) $("noteTitleInput").value = item.title;
    if ($("noteContentInput")) $("noteContentInput").value = item.content;
    if ($("noteDateInput")) $("noteDateInput").value = item.date;
    if ($("noteTimeInput")) $("noteTimeInput").value = item.time;
    if ($("noteTagsInput")) $("noteTagsInput").value = item.tags.join(", ");
    if ($("notePriorityInput")) $("notePriorityInput").value = String(item.priority ?? 0);
    if ($("noteFormTitle")) $("noteFormTitle").textContent = "Kaydı Düzenle";
    if ($("noteSubmitBtn")) $("noteSubmitBtn").textContent = "Değişiklikleri Kaydet";
    if ($("noteCancelEditBtn")) $("noteCancelEditBtn").classList.remove("is-hidden");
    this.updatePreview();
    $("noteTitleInput")?.focus();
    const mainEl = document.querySelector(".main-content");
    if (mainEl && mainEl.scrollHeight > mainEl.clientHeight) {
      mainEl.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  },

  bindEditor() {
    ["noteTitleInput", "noteContentInput", "noteDateInput", "noteTimeInput"].forEach((id) => {
      $(id)?.addEventListener("input", () => this.updatePreview());
      $(id)?.addEventListener("change", () => this.updatePreview());
    });

    $("noteAutoDetectedBadge")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-note-detect]");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const action = btn.getAttribute("data-note-detect");
      const det = this._computeAutoDetection();
      if (action === "apply") {
        this._dismissedDetectSig = "";
        this._applyDetectedToInputs(det);
        this.updatePreview();
        const parts = [det.date ? DateUtils.formatFriendlyTurkish(det.date) : "", det.time].filter(Boolean);
        if (parts.length) Toast.show(`${parts.join(" · ")} olarak ayarlandı`);
      } else if (action === "ignore") {
        this._dismissedDetectSig = det.signature;
        this.updatePreview();
      }
    });

    $("notesNewBtn")?.addEventListener("click", () => {
      this.resetEditor();
      $("noteTitleInput")?.focus();
    });
    $("noteCancelEditBtn")?.addEventListener("click", () => this.resetEditor());

    $("noteForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      let rawTitle = $("noteTitleInput")?.value.trim() || "";
      let rawContent = $("noteContentInput")?.value.trim() || "";
      if (!rawTitle && !rawContent) {
        Toast.show("Lütfen bir başlık veya not içeriği girin");
        return $("noteTitleInput")?.focus();
      }

      const det = this._computeAutoDetection();
      const shouldApplyAuto = this._dismissedDetectSig !== det.signature;

      let finalDate = $("noteDateInput")?.value || "";
      let finalTime = $("noteTimeInput")?.value || "";

      if (shouldApplyAuto) {
        if (!finalDate && det.date) finalDate = det.date;
        if (!finalTime && det.time) finalTime = det.time;

        const stripIfMatched = (val, parsed) => {
          if (!val) return "";
          const hasD = Boolean(parsed.date && finalDate);
          const hasT = Boolean(parsed.time && finalTime);
          if (hasD && hasT) return parsed.cleanText;
          if (hasD) return parsed.cleanDateOnly;
          if (hasT) return parsed.cleanTimeOnly;
          return val;
        };

        rawTitle = stripIfMatched(rawTitle, det.dtTitle);
        rawContent = stripIfMatched(rawContent, det.dtContent);
      }

      const priority = parseInt($("notePriorityInput")?.value || "0", 10) || 0;
      const payload = {
        title: rawTitle || rawContent.split("\n")[0].slice(0, 60),
        content: rawContent,
        date: finalDate,
        time: finalTime,
        tags: parseTags($("noteTagsInput")?.value || ""),
        priority,
      };

      if (this.editingId) {
        const existing = DataStore.getItemById(this.editingId);
        DataStore.updateItem(this.editingId, { ...payload, type: existing?.type || "note" });
        Toast.show("Not güncellendi");
      } else {
        DataStore.createItem({ ...payload, type: "note" });
        Toast.show(payload.date ? "Not kaydedildi ve Takvim'e işlendi" : "Not kaydedildi");
      }
      this.resetEditor();
    });
  },

  bindToolbar() {
    document.addEventListener("keydown", e => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "f") return;
      const input = $("notesSearchInput");
      if (e.defaultPrevented || e.shiftKey || Router.currentView !== "notes" || !input?.getClientRects().length || document.querySelector("dialog[open], #cmdOverlay:not(.is-hidden)")) return;
      e.preventDefault();
      input.focus();
      input.select();
    });
    let searchTimer = null;
    $("notesSearchInput")?.addEventListener("input", (e) => {
      const val = e.target.value.trim().toLocaleLowerCase("tr-TR");
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        if (this.query === val) return;
        this.query = val;
        this.render();
      }, 110);
    });
    const syncFilterBtns = () => {
      document.querySelectorAll("#notesFilterGroup .filter-pill[data-filter]").forEach((b) => {
        const active = this.activeFilters.has(b.dataset.filter);
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
      });
    };
    const OPPOSITE_FILTERS = {
      scheduled: "unscheduled",
      unscheduled: "scheduled",
      event: "note",
      note: "event",
    };
    const btns = document.querySelectorAll("#notesFilterGroup .filter-pill[data-filter]");
    btns.forEach((btn) => {
      btn.addEventListener("click", () => {
        const f = btn.dataset.filter;
        if (f === "all") {
          this.activeFilters = new Set(["all"]);
        } else {
          this.activeFilters.delete("all");
          if (this.activeFilters.has(f)) {
            this.activeFilters.delete(f);
          } else {
            if (OPPOSITE_FILTERS[f]) {
              this.activeFilters.delete(OPPOSITE_FILTERS[f]);
            }
            this.activeFilters.add(f);
          }
          if (this.activeFilters.size === 0) {
            this.activeFilters.add("all");
          }
        }
        syncFilterBtns();
        this.render();
      });
    });
    syncFilterBtns();
    const hideBtn = $("notesHideCompletedBtn");
    hideBtn?.addEventListener("click", () => {
      this.hideCompleted = !this.hideCompleted;
      hideBtn.classList.toggle("is-active", this.hideCompleted);
      hideBtn.setAttribute("aria-pressed", String(this.hideCompleted));
      hideBtn.textContent = this.hideCompleted ? "Bitenler Gizli" : "Bitenleri Gizle";
      this.render();
    });
    this._initSortDelegation();
    this._initCompleteDelegation();
  },

  _initCompleteDelegation() {
    if (window.__notesCompleteDelegationBound) return;
    window.__notesCompleteDelegationBound = true;

    document.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-toggle-complete]");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      const id = btn.getAttribute("data-toggle-complete");
      if (!id) return;
      const item = DataStore.getItemById(id);
      if (!item) return;
      DataStore.updateItem(id, { completed: !Boolean(item.completed) });
    });
  },

  _initSortDelegation() {
    if (window.__notesSortDelegationBound) return;
    window.__notesSortDelegationBound = true;

    const box = $("notes-sort-box");
    const trigger = box?.querySelector("#notes-sort-trigger");
    const dropdown = box?.querySelector("#notes-sort-dropdown");
    const currentEl = box?.querySelector("#notes-sort-current");
    const hiddenInput = $("notesSortSelect");
    if (!box || !trigger || !dropdown || !currentEl || !hiddenInput) return;

    const close = () => {
      trigger.setAttribute("aria-expanded", "false");
      dropdown.classList.remove("is-open");
    };

    const selectOption = (optBtn) => {
      const value = optBtn.dataset.sort;
      const text = optBtn.textContent.trim();
      currentEl.textContent = text;
      hiddenInput.value = value;
      dropdown.querySelectorAll(".notes-sort-opt").forEach((o) => {
        o.setAttribute("aria-selected", String(o === optBtn));
      });
      close();
      NotesView.render();
    };

    trigger.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const willOpen = !dropdown.classList.contains("is-open");
      dropdown.classList.toggle("is-open", willOpen);
      trigger.setAttribute("aria-expanded", String(willOpen));
    });

    trigger.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        close();
      } else if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const willOpen = !dropdown.classList.contains("is-open");
        dropdown.classList.toggle("is-open", willOpen);
        trigger.setAttribute("aria-expanded", String(willOpen));
      } else if (e.key === "ArrowDown" && dropdown.classList.contains("is-open")) {
        e.preventDefault();
        dropdown.querySelector(".notes-sort-opt")?.focus();
      }
    });

    dropdown.addEventListener("click", (e) => {
      const optBtn = e.target.closest(".notes-sort-opt");
      if (optBtn) {
        e.preventDefault();
        e.stopPropagation();
        selectOption(optBtn);
      }
    });

    dropdown.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        close();
        trigger.focus();
      } else if (e.key === "Enter" || e.key === " ") {
        const optBtn = e.target.closest(".notes-sort-opt");
        if (optBtn) {
          e.preventDefault();
          selectOption(optBtn);
        }
      }
    });

    document.addEventListener("click", (e) => {
      if (!box.contains(e.target)) close();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") close();
    });
  },

  render(force = false) {
    const grid = $("notesGrid");
    if (!grid) return;

    const sortSelect = $("notesSortSelect");
    const sortMode = sortSelect ? sortSelect.value : "newest";
    const nowNotes = new Date();

    const terms = DateTimeParser.normalize(this.query).split(/\s+/).filter(Boolean);
    const allItems = DataStore.getAllItems()
      .filter((item) => {
        if (this.hideCompleted && item.completed) return false;
        if (!this.activeFilters.has("all")) {
          if (this.activeFilters.has("scheduled") && !item.date) return false;
          if (this.activeFilters.has("unscheduled") && item.date) return false;
          if (this.activeFilters.has("event") && item.type !== "event") return false;
          if (this.activeFilters.has("note") && item.type !== "note") return false;
        }
        if (this.query) {
          let hay = this.searchCache.get(item);
          if (hay === undefined) {
            hay = DateTimeParser.normalize([item.title, item.content, item.tags.join(" "), item.date].join(" "));
            this.searchCache.set(item, hay);
          }
          if (!terms.every(term => hay.includes(term))) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortMode === "priority") {
          const pa = a.priority || 0;
          const pb = b.priority || 0;
          if (pa !== pb) return pb - pa;
          if (a.date && b.date) {
            const cmp = a.date.localeCompare(b.date);
            if (cmp !== 0) return cmp;
            return (a.time || "99:99").localeCompare(b.time || "99:99");
          }
          if (a.date) return -1;
          if (b.date) return 1;
          return (b.updatedAt || "").localeCompare(a.updatedAt || "");
        }
        if (sortMode === "nearest") {
          if (a.date && b.date) {
            const cmp = a.date.localeCompare(b.date);
            if (cmp !== 0) return cmp;
            return (a.time || "99:99").localeCompare(b.time || "99:99");
          }
          if (a.date) return -1;
          if (b.date) return 1;
          return (b.updatedAt || "").localeCompare(a.updatedAt || "");
        }
        if (sortMode === "farthest") {
          if (a.date && b.date) {
            const cmp = b.date.localeCompare(a.date);
            if (cmp !== 0) return cmp;
            return (b.time || "").localeCompare(a.time || "");
          }
          if (a.date) return -1;
          if (b.date) return 1;
          return (b.updatedAt || "").localeCompare(a.updatedAt || "");
        }
        return (b.updatedAt || "").localeCompare(a.updatedAt || "");
      });

    const activeItems = [];
    const pastItems = [];
    const sigParts = [sortMode, this.query, this.hideCompleted ? "1" : "0", Array.from(this.activeFilters).sort().join(",")];
    allItems.forEach((item) => {
      const passed = DateUtils.isTimePassed(item, nowNotes);
      const tState = DateUtils.getTimeState(item, nowNotes).state;
      sigParts.push(`${item.id}:${item.updatedAt}:${item.completed ? 1 : 0}:${passed ? 1 : 0}:${tState}`);
      if (passed) pastItems.push(item);
      else activeItems.push(item);
    });

    const renderSig = sigParts.join("|");
    if (!force && renderSig === this._lastRenderSig && grid.childElementCount > 0) {
      return;
    }
    const reposition=this._lastSort && this._lastSort!==sortMode ? AuroraFeedback.sort(grid) : null;
    this._lastSort=sortMode;
    this._lastRenderSig = renderSig;
    this._nearEnd?.disconnect();
    this._pendingCards = new WeakMap();
    this._batches = [];

    if (!activeItems.length && !pastItems.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><h3 class="empty-title">Gösterilecek kayıt bulunamadı</h3><p class="empty-description">Yukarıdaki alandan yeni bir not ekleyebilir veya arama/filtre kriterini temizleyebilirsin.</p></div>`;
      return;
    }

    const createCard = (item, isPast = false) => {
      const isDone = Boolean(item.completed);
      const timeInfo = DateUtils.getTimeState(item, nowNotes);
      const isExpired = timeInfo.state === "passed";
      const timeStateClass = DateUtils.getTimeStateClass(item, nowNotes);
      const priority = Number(item.priority) || 0;

      const card = document.createElement("article");
      card.dataset.sortId=item.id;
      card.className =
        "note-card" +
        (isPast ? " note-card-past" : "") +
        (isDone ? " is-completed" : "") +
        (isExpired ? " is-time-passed" : "") +
        (priority === 3 ? " redline" : "");

      const header = document.createElement("div");
      header.className = "note-card-header";
      const badges = document.createElement("div");
      badges.className = "note-card-badges";

      badges.appendChild(createCompleteButton(item));

      const typePill = document.createElement("span");
      typePill.className = `type-pill ${item.type === "event" ? "type-pill-event" : "type-pill-note"}`;
      typePill.textContent = item.type === "event" ? "Etkinlik" : "Not";
      badges.appendChild(typePill);

      if (item.date) {
        const calBadge = document.createElement("button");
        calBadge.type = "button";
        calBadge.className = "calendar-badge";
        calBadge.dataset.noteAct = "cal";
        calBadge.dataset.noteDate = item.date;
        calBadge.textContent = "Takvimde";
        badges.appendChild(calBadge);
      }

      if (isExpired && !isDone) {
        const expiredBadge = document.createElement("span");
        expiredBadge.className = "time-passed-badge";
        expiredBadge.textContent = "Süresi Geçti";
        badges.appendChild(expiredBadge);
      }

      const prioNode = createPriorityBadgeNode(priority);
      if (prioNode) badges.appendChild(prioNode);

      const actions = document.createElement("div");
      actions.className = "day-item-actions";
      actions.innerHTML =
        `<button type="button" class="icon-action-btn" data-note-act="edit" data-note-id="${escapeHtml(item.id)}" title="Düzenle" aria-label="Düzenle">${ICON_EDIT}</button>` +
        `<button type="button" class="icon-action-btn is-danger" data-note-act="delete" data-note-id="${escapeHtml(item.id)}" title="Sil" aria-label="Sil">${ICON_DELETE}</button>`;

      header.append(badges, actions);

      const title = document.createElement("h3");
      title.className = "note-card-title";
      title.textContent = item.title;
      card.append(header, title);

      if (item.content && item.content !== item.title) {
        const p = document.createElement("p");
        p.className = "note-card-content";
        p.textContent = item.content;
        card.appendChild(p);
      }

      const footer = document.createElement("div");
      footer.className = "note-card-footer";
      const tagsWrap = document.createElement("div");
      tagsWrap.className = "note-tags";
      for (let i = 0; i < item.tags.length; i++) {
        const chip = document.createElement("span");
        chip.className = "tag-chip";
        chip.textContent = `#${item.tags[i]}`;
        tagsWrap.appendChild(chip);
      }

      const meta = document.createElement("span");
      meta.className = "note-date-meta" + (timeStateClass ? ` ${timeStateClass}` : "");
      meta.textContent = item.date
        ? (item.time ? `${DateUtils.formatShortTurkish(item.date)} · ${item.time}` : DateUtils.formatShortTurkish(item.date))
        : "Tarihsiz";

      footer.append(tagsWrap, meta);
      card.appendChild(footer);
      return card;
    };


    const wasPastOpen = Boolean(grid.querySelector(".notes-past-section")?.open);
    const INITIAL_BATCH = 9;
    const firstBatch = activeItems.slice(0, INITIAL_BATCH);
    const remainingBatch = activeItems.slice(INITIAL_BATCH);

    const activeFrag = document.createDocumentFragment();
    firstBatch.forEach((item) => activeFrag.appendChild(createCard(item, false)));

    let pastSection = null;
    if (pastItems.length) {
      pastSection = document.createElement("details");
      pastSection.className = "notes-past-section";
      pastSection.open = wasPastOpen;
      pastSection.innerHTML = `
        <summary class="notes-past-summary">
          <span>Tarihi Geçmişler</span>
          <span class="notes-past-count">${pastItems.length} kayıt</span>
        </summary>
        <div class="notes-past-grid" id="notesPastGrid"></div>
      `;
      const pastGrid = pastSection.querySelector("#notesPastGrid");
      let pastHydrated = false;
      const hydratePast = () => {
        if (pastHydrated || !pastGrid || (!wasPastOpen && !pastGrid.isConnected)) return;
        pastHydrated = true;
        this._batches.unshift({items:pastItems, i:0, card:createCard, past:true, host:pastGrid, before:null});
        this.resumeBatches();
      };
      if (wasPastOpen) {
        hydratePast();
      } else {
        pastSection.addEventListener("toggle", () => {
          if (pastSection.open) hydratePast();
        });
      }
      activeFrag.appendChild(pastSection);
    }

    grid.replaceChildren(activeFrag);
    reposition?.();

    if (remainingBatch.length) {
      this.queueBatch({items:remainingBatch, i:0, card:createCard, past:false, host:grid, before:pastSection},
        pastSection ? pastSection.previousElementSibling : grid.lastElementChild);
    }
  },
};
