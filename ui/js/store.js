// Keep one writable occurrence. The anniversary origin survives yearly rollover.
const Annual = {
  labels: {birthday:"Doğum günü", anniversary:"Yıl dönümü", reminder:"Yıllık hatırlatıcı"},
  kind(item) {
    return /^annual:(birthday|anniversary|reminder|anniversary:\d{4})(?::leap)?$/.exec(item?.source)?.[1]?.split(":")[0] || "";
  },
  originYear(item) {
    return Number(/^annual:anniversary:(\d{4})(?::leap)?$/.exec(item?.source)?.[1]) || 0;
  },
  startDate(item) {
    const origin = this.originYear(item);
    return origin ? this.inYear(item,origin) : item.date;
  },
  milestone(item) {
    const origin = this.originYear(item);
    if (!origin) return "";
    const years = Number(item.date.slice(0,4)) - origin;
    return years > 0 ? years + ". senesi" : "Başlangıç";
  },
  displayTitle(item) {
    const milestone = this.milestone(item);
    return milestone ? item.title + " · " + milestone : item.title;
  },
  source(kind, date, previous) {
    const leap = date.endsWith("-02-29") || (previous?.date === date && previous.source?.endsWith(":leap"));
    const origin = kind === "anniversary" ? ":" + date.slice(0,4) : "";
    return "annual:" + kind + origin + (leap ? ":leap" : "");
  },
  inYear(item, year) {
    const md = item.source.endsWith(":leap") ? "02-29" : item.date.slice(5);
    return year + "-" + (md === "02-29" && new Date(year,1,29).getMonth() !== 1 ? "02-28" : md);
  },
  next(item, today, nowTime = "") {
    const year = Math.max(+today.slice(0,4), +item.date.slice(0,4));
    const date = this.inYear(item, year);
    return date < today || (date === today && item.time && item.time <= nowTime) ? this.inYear(item, year+1) : date;
  },
  range(items, start, end) {
    const result = [];
    const first = +start.slice(0,4), last = +end.slice(0,4);
    for (const item of items) {
      if (!item.date) continue;
      if (item.date >= start && item.date <= end) result.push(item);
      if (!this.kind(item)) continue;
      const current = +item.date.slice(0,4);
      for (let year=Math.max(first, this.originYear(item) || current); year<=last; year++) {
        if (year === current) continue;
        const date = this.inYear(item,year);
        if (date >= start && date <= end) result.push({...item,date,completed:false,projection:true});
      }
    }
    return result;
  },
};

class DataStoreClass {
  constructor(key) {
    this.key = key;
    this.state = null;
    this.listeners = new Set();
    this.apiEnabled = typeof AuroraApi !== "undefined" && AuroraApi.isBackendAvailable();
    this._settingsSyncTimer = null;
    this._saveTimer = null;
    this._saveDirty = false;
    this._writeChain = Promise.resolve();
    this._pendingSettings = null;
    this._revision = 0;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.whenWritesSettled();
    });
    window.addEventListener("pagehide", () => this.whenWritesSettled());
    window.addEventListener("pagehide", () => this._flushSaveNow());
    window.addEventListener("beforeunload", () => this._flushSaveNow());
  }

  init() {
    this._preloaded = false;
    this.state = this._load();
    this._save();
    this.reconcileExamPriorities();
    if (!this._preloaded) {
      this.syncFromServer();
    }
    return this.state;
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify(type, meta = null) {
    this.listeners.forEach((fn) => fn(this.state, type, meta));
  }

  _normalize(raw) {
    if (!raw || typeof raw !== "object") return null;
    const content = typeof raw.content === "string" ? raw.content : "";
    const title = typeof raw.title === "string" && raw.title.trim()
      ? raw.title.trim()
      : content.split("\n")[0].slice(0, 60).trim() || "Başlıksız Kayıt";
    return {
      id: raw.id || `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type: raw.type === "event" ? "event" : "note",
      title,
      content,
      date: typeof raw.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : "",
      time: typeof raw.time === "string" && /^\d{2}:\d{2}$/.test(raw.time) ? raw.time : "",
      tags: Array.isArray(raw.tags) ? raw.tags.map((t) => String(t).trim()).filter(Boolean) : [],
      source: typeof raw.source === "string" && raw.source.trim() ? raw.source.trim() : "manual",
      updatedAt: raw.updatedAt || raw.updated_at || raw.createdAt || new Date().toISOString(),
      priority: (() => { const pr = Number(raw.priority); return Number.isFinite(pr) && [0, 1, 2, 3].includes(pr) ? pr : 0; })(),
      completed: Boolean(raw.completed),
      shortLabel: typeof raw.shortLabel === "string" ? raw.shortLabel.trim().slice(0, 18) : "",
      durationMin: (() => {
        const n = Number(raw.durationMin ?? raw.duration_min ?? 60);
        return Number.isFinite(n) ? Math.max(15, Math.min(960, Math.round(n))) : 60;
      })(),
    };
  }

  _load() {
    try {
      const pre = typeof AuroraApi !== "undefined" ? AuroraApi.getPreload() : null;
      if (pre) {
        this._preloaded = true;
        return {
          ...structuredClone(DEFAULT_STATE),
          userSettings: { ...DEFAULT_STATE.userSettings, ...(pre.userSettings || {}) },
          items: Array.isArray(pre.items) ? pre.items.map((x) => this._normalize(x)).filter(Boolean) : [],
          habitProfile: pre.habitProfile && typeof pre.habitProfile === "object" ? pre.habitProfile : {},
          dailyAiCache: pre.dailyAiCache ?? null,
        };
      }
      const raw = localStorage.getItem(this.key);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const p = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_STATE),
        ...p,
        userSettings: { ...DEFAULT_STATE.userSettings, ...(p?.userSettings || {}) },
        items: Array.isArray(p?.items) ? p.items.map((x) => this._normalize(x)).filter(Boolean) : [],
        habitProfile: p?.habitProfile && typeof p.habitProfile === "object" ? p.habitProfile : {},
        dailyAiCache: p?.dailyAiCache ?? null,
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  _flushSaveNow() {
    if (!this._saveDirty || !this.state) return;
    clearTimeout(this._saveTimer);
    this._saveTimer = null;
    this._saveDirty = false;
    // Desktop (SQLite) and Demo (demo-adapter localStorage) persist via AuroraApi directly
    if ((IS_DESKTOP_APP() || (typeof AuroraApi !== "undefined" && AuroraApi.isDemo())) && this.apiEnabled) return;
    try {
      localStorage.setItem(this.key, JSON.stringify(this.state, (key, value) => key === "nvidiaApiKey" ? undefined : value));
    } catch (e) {
      this._saveDirty = true;
      this._warnWrite();
    }
  }

  _save(immediate = false) {
    this._saveDirty = true;
    clearTimeout(this._saveTimer);
    if (immediate) {
      this._flushSaveNow();
      return;
    }
    this._saveTimer = setTimeout(() => this._flushSaveNow(), 220);
  }



  async syncFromServer() {
    try {
      const request = this._syncRequest = Symbol();
      let remote, revision;
      do {
        const writes = this.whenWritesSettled();
        revision = this._revision;
        await writes;
        if (request !== this._syncRequest) return;
        remote = await AuroraApi.state.get();
        if (request !== this._syncRequest) return;
        if (!remote) {
          if (this.apiEnabled) this._warnWrite("Veriler yüklenemedi. Yeni kayıt eklemeden önce uygulamayı yeniden açın.");
          return;
        }
      } while (revision !== this._revision);

      const remoteItems = Array.isArray(remote.items)
        ? remote.items.map((x) => this._normalize(x)).filter(Boolean)
        : [];
      const remoteSettings = { ...DEFAULT_STATE.userSettings, ...(remote.userSettings || {}) };

      const serverEmpty = remoteItems.length === 0 && !remoteSettings.name;
      const localHasData = this.state.items.length > 0 || Boolean(this.state.userSettings.name);
      if (serverEmpty && localHasData && !localStorage.getItem("auraSqliteMigrated")) {
        if (!await AuroraApi.settings.update(this.state.userSettings)) return this._warnWrite();
        for (const item of [...this.state.items].reverse()) {
          if (!await AuroraApi.items.create(item)) return this._warnWrite();
        }
        localStorage.setItem("auraSqliteMigrated", "1");
        return;
      }

      const prevItemsJson = JSON.stringify(this.state.items);
      const prevSettingsJson = JSON.stringify(this.state.userSettings);
      const nextItemsJson = JSON.stringify(remoteItems);
      const nextSettingsJson = JSON.stringify(remoteSettings);
      const itemsChanged = prevItemsJson !== nextItemsJson;
      const settingsChanged = prevSettingsJson !== nextSettingsJson;

      localStorage.setItem("auraSqliteMigrated", "1");
      try { localStorage.setItem("auroraThemeCache", remoteSettings.theme || "system"); } catch (_) {}
      if (Array.isArray(remote.drawerItems)) {
        window.__AURORA_DRAWER_ITEMS__ = remote.drawerItems;
      }
      this.state = {
        userSettings: remoteSettings,
        items: remoteItems,
        habitProfile: remote.habitProfile && typeof remote.habitProfile === "object" ? remote.habitProfile : {},
        dailyAiCache: remote.dailyAiCache ?? null,
      };
      if (itemsChanged || settingsChanged) {
        this._save();
      }

      if (settingsChanged) {
        ThemeManager.apply(this.state.userSettings.theme);
        const nameInput = $("settingNameInput");
        if (nameInput && document.activeElement !== nameInput) {
          nameInput.value = this.state.userSettings.name;
        }
        this._notify("settings");
      }
      if (itemsChanged) {
        this._notify("items");
      }
    } catch (e) {
      console.warn("syncFromServer hatası:", e);
    }
  }

  _ensureState() {
    if (!this.state) this.state = this._load();
    return this.state;
  }

  getUserSettings() {
    return this._ensureState().userSettings;
  }

  updateUserSettings(partial, { immediate = false } = {}) {
    const changedKeys = Object.keys(partial || {});
    this.state.userSettings = { ...this.state.userSettings, ...partial };
    if (partial && partial.theme) { try { localStorage.setItem("auroraThemeCache", partial.theme); } catch (_) {} }
    this._save(immediate);
    this._notify("settings", changedKeys);

    const buildPayload = () => {
      const copy = { ...this.state.userSettings };
      if (IS_DESKTOP_APP() || (typeof copy.nvidiaApiKey === "string" && copy.nvidiaApiKey.includes("••••"))) {
        delete copy.nvidiaApiKey;
      }
      return copy;
    };

    clearTimeout(this._settingsSyncTimer);
    this._revision++;
    this._pendingSettings = buildPayload;
    if (immediate) return this.whenWritesSettled();
    this._settingsSyncTimer = setTimeout(() => this.whenWritesSettled(), 180);
    return Promise.resolve(null);
  }

  saveLastView(view) {
    if (!view) return;
    this._ensureState().userSettings.lastView = view;
    this._save(false);
    this._enqueueWrite(() => AuroraApi.settings.update({ lastView: view }));
  }

  getAllItems() {
    return [...this._ensureState().items];
  }

  getItemById(id) {
    return this._ensureState().items.find((i) => i.id === id) || null;
  }

  calendarRange(start, end) {
    return Annual.range(this._ensureState().items, start, end);
  }

  getItemsByDate(dateStr) {
    return DateUtils.sortByTime(this.calendarRange(dateStr,dateStr));
  }

  _warnWrite(message) {
    if (document.getElementById("save-warning")) return;
    const warning = document.createElement("button");
    warning.id = "save-warning";
    warning.type = "button";
    warning.setAttribute("role", "alert");
    warning.textContent = message || "Değişiklik kaydedilemedi. Kapatmadan önce içeriği kopyalayın ve tekrar deneyin.  ×";
    warning.onclick = () => warning.remove();
    document.body.append(warning);
  }

  _enqueueWrite(fn) {
    this._revision++;
    this._writeChain = this._writeChain.then(() => fn()).then(result => {
      if (result == null || result.error || result.ok === false) this._warnWrite();
      return result;
    }).catch(() => {
      this._warnWrite();
      return null;
    });
    return this._writeChain;
  }

  whenWritesSettled() {
    if (this._pendingSettings) {
      clearTimeout(this._settingsSyncTimer);
      const payload = this._pendingSettings();
      this._pendingSettings = null;
      this._enqueueWrite(() => AuroraApi.settings.update(payload));
    }
    return this._writeChain;
  }

  _itemMatchesExam(item, ex) {
    if (!item || !ex || item.completed) return false;
    const courseWords = DateTimeParser.normalize(ex.course || "")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3);
    if (!courseWords.length) return false;

    const itemBlob = DateTimeParser.normalize(`${item.title || ""} ${item.content || ""}`);
    const itemWords = itemBlob.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    if (!itemWords.length) return false;

    const hasCourse = courseWords.some((cw) => {
      const stem = cw.length >= 5 ? cw.slice(0, 5) : cw;
      return itemWords.some((iw) => iw.startsWith(stem) || cw.startsWith(iw.slice(0, 5)));
    });
    if (!hasCourse) return false;

    const s = ex.startDate || ex.date || "";
    const e = ex.endDate || s;
    const onExamDate = Boolean(item.date && s && item.date >= s && item.date <= e);
    const hasExamWord = /\b(vize|final|sinav|quiz|butunleme)\w*/.test(itemBlob) ||
      (Array.isArray(item.tags) && item.tags.some((t) => DateTimeParser.normalize(t) === "sinav"));
    return onExamDate || hasExamWord;
  }

  syncExamPriorityFromItem(item, { overwrite = false } = {}) {
    if (this._syncingExamLink || !item || item.completed) return;
    const itemPrio = Number(item.priority) || 0;
    if (!overwrite && itemPrio <= 0) return;

    const settings = this.getUserSettings();
    const roleCfg = settings?.roleConfig;
    if (!roleCfg || !Array.isArray(roleCfg.exams) || !roleCfg.exams.length) return;

    let changed = false;
    const nextExams = roleCfg.exams.map((ex) => {
      if (!ex || typeof ex !== "object" || !this._itemMatchesExam(item, ex)) return ex;
      const curP = Number(ex.priority) || 0;
      if (overwrite) {
        if (curP === itemPrio) return ex;
        changed = true;
        return { ...ex, priority: itemPrio, priorityManual: itemPrio === 0 };
      }
      if (curP > 0 || ex.priorityManual) return ex;
      changed = true;
      return { ...ex, priority: itemPrio };
    });

    if (changed) {
      this._syncingExamLink = true;
      try {
        this.updateUserSettings({ roleConfig: { ...roleCfg, exams: nextExams } });
      } finally {
        this._syncingExamLink = false;
      }
    }
  }

  syncItemsFromExams(exams) {
    if (this._syncingExamLink || !Array.isArray(exams) || !exams.length) return;
    const items = this._ensureState().items;
    this._syncingExamLink = true;
    try {
      exams.forEach((ex) => {
        if (!ex || typeof ex !== "object") return;
        const exPrio = Number(ex.priority) || 0;
        items.forEach((it) => {
          if (this._itemMatchesExam(it, ex) && (Number(it.priority) || 0) !== exPrio) {
            this.updateItem(it.id, { priority: exPrio });
          }
        });
      });
    } finally {
      this._syncingExamLink = false;
    }
  }

  reconcileExamPriorities() {
    if (this._syncingExamLink) return;
    const settings = this.getUserSettings();
    const roleCfg = settings?.roleConfig;
    if (!roleCfg || !Array.isArray(roleCfg.exams) || !roleCfg.exams.length) return;
    const activeItems = this._ensureState().items.filter((it) => !it.completed);

    let examsChanged = false;
    const nextExams = roleCfg.exams.map((ex) => {
      if (!ex || typeof ex !== "object") return ex;
      const curP = Number(ex.priority) || 0;
      if (curP > 0 || ex.priorityManual) return ex;
      const matchedPrios = activeItems
        .filter((it) => this._itemMatchesExam(it, ex) && (Number(it.priority) || 0) > 0)
        .map((it) => Number(it.priority));
      if (!matchedPrios.length) return ex;
      examsChanged = true;
      return { ...ex, priority: Math.max(...matchedPrios) };
    });

    if (examsChanged) {
      this._syncingExamLink = true;
      try {
        this.updateUserSettings({ roleConfig: { ...roleCfg, exams: nextExams } });
      } finally {
        this._syncingExamLink = false;
      }
    }
  }

  // Recheck inside the write queue. A second click, midnight, or a calendar
  // edit while waiting must not create a duplicate or complete a different plan.
  completeHabit(date, title, matchesTitle) {
    return this._enqueueWrite(async () => {
      if (date !== DateUtils.toLocalDateStr()) return {stale:true};
      const candidates = this.state.items.filter(i =>
        i.type === "event" && i.date === date && matchesTitle(i.title));
      if (candidates.length > 1 || candidates[0]?.completed) return {existing:true};
      const source = candidates[0];
      const item = source || this._normalize({type:"event",title,date,completed:true,tags:["Zincir"]});
      const patch = AuroraApi.isDemo() ? {...item,completed:true} :
        {completeHabit:{date,title:item.title}};
      const result = source ? await AuroraApi.items.update(source.id, patch) :
        await AuroraApi.items.create(item);
      const saved = result?.item || result;
      if (!saved || result.error || result.ok === false || saved.id !== item.id ||
          saved.type !== "event" || saved.date !== date || saved.title !== item.title ||
          saved.completed !== true) return null;
      if (source) {
        const index = this.state.items.indexOf(source);
        if (index < 0) return {stale:true};
        this.state.items[index] = this._normalize(saved);
      } else {
        this.state.items.unshift(this._normalize(saved));
      }
      this._save();
      this._notify("items");
      return {ok:true};
    });
  }

  async moveChatEvent(act) {
    return this._enqueueWrite(async () => {
      const source = this.getItemById(act.itemId);
      if (!source || source.type !== "event" || source.completed || !act.from ||
          source.date !== act.from.date || source.time !== act.from.time ||
          !DateUtils.canSuggest(act)) return {stale:true};
      const result = await AuroraApi.items.update(source.id, {
        date:act.date, time:act.time, moveFrom:act.from,
      });
      if (result?.item?.id !== source.id || result.item.date !== act.date ||
          result.item.time !== act.time || result.error || result.ok === false) return {stale:true};
      // A later optimistic edit, if any, owns the visible object.
      const index = this.state.items.indexOf(source);
      if (index !== -1) {
        this.state.items[index] = this._normalize(result.item);
        this._save();
        this._notify("items");
      }
      return {ok:true};
    });
  }

  // Button-approved model proposals use the same commit-before-display rule.
  async applyChatProposal(itemId, payload) {
    return this._enqueueWrite(async () => {
      if (itemId) {
        const result = await AuroraApi.items.delete(itemId);
        if (!result?.deleted || result.id !== itemId) return null;
        this.state.items = this.state.items.filter(it => it.id !== itemId);
      } else {
        const proposed = this._normalize(payload);
        const duplicate = this.state.items.find(it => it.type === proposed.type &&
          it.date === proposed.date && it.time === proposed.time && it.title === proposed.title &&
          it.content === proposed.content);
        if (duplicate) return {existing:true};
        const result = await AuroraApi.items.create(proposed);
        if (!result?.item?.id || result.error || result.ok === false) return null;
        const saved = this._normalize(result.item);
        this.state.items.unshift(saved);
        this.syncExamPriorityFromItem(saved, {overwrite:false});
      }
      this._save();
      this._notify("items");
      return {ok:true};
    });
  }

  async calendarChat(send) {
    // Publish committed changes once, even if the user switched views while waiting.
    return this._enqueueWrite(async () => {
      const result = await send();
      if (!Array.isArray(result?.added) || !Array.isArray(result?.removed)) return null;
      if (result.added.length || result.removed.length) {
        const ids = new Set([...result.removed, ...result.added.map(it => it.id)]);
        this.state.items = [...result.added.map(it => this._normalize(it)), ...this.state.items.filter(it => !ids.has(it.id))];
        this._save();
        this._notify("items");
      }
      return result;
    });
  }

  async createWeek(plan) {
    // Publish one state change only after the complete batch has been accepted.
    const result = await this._enqueueWrite(() => AuroraApi.items.createWeek(plan));
    if (!Array.isArray(result?.items) || result.error || result.ok === false) return null;
    const added = result.items.map(item => this._normalize(item)).filter(Boolean);
    if (added.length) {
      this.state.items.unshift(...added);
      this._save();
      this._notify("items");
    }
    return added;
  }

  createItem(payload, onWrite) {
    const item = this._normalize({ ...payload, updatedAt: new Date().toISOString() });
    this.state.items.unshift(item);
    this._save();
    const write = this._enqueueWrite(() => AuroraApi.items.create(item));
    onWrite?.(write);
    this._notify("items");
    this.syncExamPriorityFromItem(item, { overwrite: false });
    return item;
  }

  updateItem(id, partial) {
    const idx = this.state.items.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    const updated = this._normalize({
      ...this.state.items[idx],
      ...partial,
      id,
      updatedAt: new Date().toISOString(),
    });
    this.state.items[idx] = updated;
    this._save();
    this._enqueueWrite(() => AuroraApi.items.update(id, updated));
    this._notify("items");
    this.syncExamPriorityFromItem(updated, { overwrite: Object.prototype.hasOwnProperty.call(partial || {}, "priority") });
    return updated;
  }

  deleteItem(id, onWrite) {
    const prev = this.state.items.length;
    this.state.items = this.state.items.filter((i) => i.id !== id);
    if (this.state.items.length === prev) return false;
    this._save();
    const write = this._enqueueWrite(() => AuroraApi.items.delete(id));
    onWrite?.(write);
    this._notify("items");
    return true;
  }
}

const DataStore = new DataStoreClass(typeof STORAGE_KEY !== "undefined" ? STORAGE_KEY : "appState");

