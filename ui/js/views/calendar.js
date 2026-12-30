// Calendar membership travels with the item in JSON backups. Visibility is device-local.
const CalendarLayers=(()=>{
  const key="aurora.layers.1", prefix="Takvim:";
  const defaults=["Kişisel","İş","Doğum günü","Ulusal"];
  const valid=name=>typeof name==="string" && name.trim() && name.length<=40 && !/[,\n]/.test(name);
  let saved;
  try{saved=JSON.parse(localStorage.getItem(key))}catch{}
  const names=new Set(defaults),hidden=new Set();
  for(const name of Array.isArray(saved?.names)?saved.names:[])if(valid(name))names.add(name);
  for(const name of Array.isArray(saved?.hidden)?saved.hidden:[])if(names.has(name))hidden.add(name);
  const isTag=t=>t.startsWith(prefix)&&valid(t.slice(prefix.length));
  const of=item=>item.tags?.find(isTag)?.slice(prefix.length) || (Annual.kind(item)==="birthday"?"Doğum günü":"Kişisel");
  const visible=item=>!hidden.has(of(item));
  const label=n=>Regions.en()?(["Personal","Work","Birthdays","National"][defaults.indexOf(n)]||n):n;
  function save(){
    try{localStorage.setItem(key,JSON.stringify({names:[...names],hidden:[...hidden]}))}
    catch{Toast.show("Takvim tercihleri kaydedilemedi")}
  }
  function mount(){
    const panel=document.createElement("details");
    panel.id="calendarLayers";
    panel.innerHTML='<summary></summary><div class="layer-list"></div><form><input maxlength="40" class="field-input" required><button class="btn-soft"></button></form>';
    document.querySelector("#view-calendar .calendar-layout").before(panel);
    const select=document.createElement("select");
    select.id="itemCalendar";select.className="field-input";
    $("calItemTags").before(select);
    const input=panel.querySelector("input"),list=panel.querySelector(".layer-list");
    function draw(){
      for(const item of DataStore.getAllItems())names.add(of(item));
      const msg=Regions.msg;
      panel.querySelector("summary").textContent=msg("Takvimler","Calendars")+" · "+(names.size-hidden.size)+"/"+names.size;
      input.placeholder=msg("Yeni takvim adı","New calendar name");
      input.setAttribute("aria-label",input.placeholder);
      panel.querySelector("button").textContent=msg("Oluştur","Create");
      const current=select.value;
      select.setAttribute("aria-label",msg("Takvim","Calendar"));
      select.replaceChildren(new Option(msg("Takvim seç (otomatik)","Calendar (automatic)"),""));
      list.replaceChildren();
      for(const name of names){
        const row=document.createElement("label"),toggle=document.createElement("input");
        toggle.type="checkbox";toggle.checked=!hidden.has(name);
        toggle.onchange=()=>{
          toggle.checked?hidden.delete(name):hidden.add(name);
          save();CalendarView.render();draw();
          list.querySelectorAll("input")[[...names].indexOf(name)].focus({preventScroll:true});
        };
        row.append(toggle,label(name));list.append(row);
        select.add(new Option(label(name),name));
      }
      select.value=current;
    }
    panel.ontoggle=()=>{if(panel.open)draw()};
    panel.querySelector("form").onsubmit=e=>{
      e.preventDefault();
      const name=input.value.trim().normalize();
      if(!valid(name)||[...names].some(n=>label(n).toLocaleLowerCase("tr")===name.toLocaleLowerCase("tr")||n===name)){
        Toast.show(Regions.msg("Farklı ve virgülsüz bir ad gir.","Choose a unique name without commas."));return;
      }
      names.add(name);save();draw();input.value="";select.value=name;
    };
    draw();
    new MutationObserver(draw).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  }
  return {mount,visible,hidden,of,isTag,assign(tags){
    const name=$("itemCalendar").value;
    return [...tags.filter(t=>!isTag(t)),...(name?[prefix+name]:[])];
  }};
})();
const CalendarView = {
  year: new Date().getFullYear(),
  month: new Date().getMonth(),
  selectedDate: DateUtils.toLocalDateStr(),
  editingId: null,
  _editingOriginalDate: "",
  _editingOriginalTime: "",
  viewMode: "month", // "month" | "timeline"
  _gridDirty: true,
  itemLabel(item) {
    const kind = Annual.kind(item);
    return [Annual.labels[kind], item.time, Annual.displayTitle(item)].filter(Boolean).join(" ");
  },
  _lastScheduleData: null,
  _scheduleReqId: 0,
  _timelineScrollTop: null,
  _timelineLastDate: "",
  _tlStartHour: 0,
  _tlEndHour: 24,
  _tlSelection: null,
  _tlDragState: null,

  init() {
    CalendarLayers.mount();
    this.mountSmartControls();
    $("northAdd")?.addEventListener("click", () => {
      Router.navigate("home");
      $("quickPlanInput")?.focus();
    });
    $("calPrevBtn")?.addEventListener("click", () => {
      if (this.viewMode === "week") {
        this.focusDate(DateUtils.toLocalDateStr(DateUtils.addDays(DateUtils.parseLocalDate(this.selectedDate), -7)));
        return;
      }
      if (this.viewMode === "timeline") {
        const curDt = DateUtils.parseLocalDate(this.selectedDate) || new Date();
        this.focusDate(DateUtils.toLocalDateStr(DateUtils.addDays(curDt, -1)));
        return;
      }
      this.month -= 1;
      if (this.month < 0) { this.month = 11; this.year -= 1; }
      this.render();
    });
    $("calNextBtn")?.addEventListener("click", () => {
      if (this.viewMode === "week") {
        this.focusDate(DateUtils.toLocalDateStr(DateUtils.addDays(DateUtils.parseLocalDate(this.selectedDate), 7)));
        return;
      }
      if (this.viewMode === "timeline") {
        const curDt = DateUtils.parseLocalDate(this.selectedDate) || new Date();
        this.focusDate(DateUtils.toLocalDateStr(DateUtils.addDays(curDt, 1)));
        return;
      }
      this.month += 1;
      if (this.month > 11) { this.month = 0; this.year += 1; }
      this.render();
    });
    $("calTodayBtn")?.addEventListener("click", () => this.focusDate(DateUtils.toLocalDateStr()));
    $("calFormCancelBtn")?.addEventListener("click", () => this.resetForm());
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && this._tlSelection && Router.currentView === "calendar") {
        e.preventDefault();
        this.clearTimelineSelection();
      }
    });
    this.bindForm();

    // Browser chrome changes the viewport height during touch scrolling.
    window.matchMedia("(max-width: 768px)").addEventListener("change", ({ matches }) => {
      if (!matches) return;
      if (Router.currentView === "calendar") this.renderMobileUpcoming();
      else ViewScheduler.markDirty("calendar");
    });

    if (Router.currentView === "calendar") {
      ViewScheduler.dirty.calendar = false;
      this.render();
    } else {
      ViewScheduler.dirty.calendar = true;
    }
  },

  focusDate(dateStr) {
    const dt = DateUtils.parseLocalDate(dateStr);
    if (!dt) return;
    this.year = dt.getFullYear();
    this.month = dt.getMonth();
    this.selectedDate = dateStr;
    this.resetForm();
    if (Router.currentView === "calendar") {
      ViewScheduler.dirty.calendar = false;
      this.render();
    } else {
      ViewScheduler.dirty.calendar = true;
    }
  },

  syncPickerDisplay(inputEl) {
    if (!inputEl) return;
    if (typeof PastelPicker !== "undefined" && typeof PastelPicker.syncInput === "function") {
      try { PastelPicker.syncInput(inputEl); return; } catch (_) {}
    }
    const wrap = inputEl.closest(".pastel-picker-wrap, .pp-wrap");
    if (wrap) {
      const lbl = wrap.querySelector(".pastel-picker-value, .pp-value, .pp-display");
      if (lbl) {
        if (!inputEl.value) {
          lbl.textContent = inputEl.type === "time" ? "--:--" : "Tarih seç";
        } else if (inputEl.type === "date" && /^\d{4}-\d{2}-\d{2}$/.test(inputEl.value)) {
          const [y, m, d] = inputEl.value.split("-");
          lbl.textContent = `${d}.${m}.${y}`;
        } else {
          lbl.textContent = inputEl.value;
        }
      }
    }
  },

  getSelectedDurationMin() {
    const sel = $("calItemDuration");
    if (!sel) return 60;
    if (sel.value === "custom") {
      const hrs = parseFloat($("calItemDurationCustom")?.value || "2.5");
      if (Number.isFinite(hrs) && hrs > 0) {
        return Math.max(15, Math.min(960, Math.round(hrs * 60)));
      }
      return 150;
    }
    const val = parseInt(sel.value || "60", 10);
    return Number.isFinite(val) ? Math.max(15, Math.min(960, val)) : 60;
  },

  setDurationUi(mins) {
    const sel = $("calItemDuration");
    const customWrap = $("calDurationCustomWrap");
    const customInp = $("calItemDurationCustom");
    if (!sel) return;
    const clamped = Math.max(15, Math.min(960, Math.round(Number(mins) || 60)));
    const presetVals = new Set(["15", "25", "30", "45", "60", "90", "120", "180", "240", "300", "360", "480", "720"]);
    if (presetVals.has(String(clamped))) {
      sel.value = String(clamped);
      customWrap?.classList.add("is-hidden");
    } else {
      sel.value = "custom";
      if (customInp) customInp.value = String(Math.round((clamped / 60) * 10) / 10);
      customWrap?.classList.remove("is-hidden");
    }
  },

  enforceValidDateTime({ notify = true } = {}) {
    if (this._validatingDt || Annual.labels[$("calItemType")?.value]) return true; // Annual.next resolves past dates when saving.
    this._validatingDt = true;
    try {
      const dateEl = $("calItemDate");
      const timeEl = $("calItemTime");
      const now = new Date();
      const today = DateUtils.toLocalDateStr(now);
      const nowTime = `${DateUtils.pad(now.getHours())}:${DateUtils.pad(now.getMinutes())}`;

      if (dateEl) dateEl.min = today;

      const curDate = (dateEl?.value || this.selectedDate || "").trim();
      const curTime = (timeEl?.value || "").trim();

      if (curDate && curDate < today) {
        if (!this.editingId || curDate !== this._editingOriginalDate) {
          if (dateEl) {
            dateEl.value = today;
            this.syncPickerDisplay(dateEl);
          }
          if (notify) Toast.show("Geçmiş bir tarih seçilemez — bugün seçildi");
          return false;
        }
      }

      if (curDate === today && curTime && curTime <= nowTime) {
        const unchangedEditTime = Boolean(
          this.editingId && curDate === this._editingOriginalDate && curTime === this._editingOriginalTime
        );
        if (!unchangedEditTime) {
          if (timeEl) {
            timeEl.value = "";
            this.syncPickerDisplay(timeEl);
          }
          if (notify) Toast.show("Geçmiş bir saat seçilemez — ileri bir saat seç");
          return false;
        }
      }
      return true;
    } finally {
      this._validatingDt = false;
    }
  },

  resetForm() {
    this.editingId = null;
    this._editingOriginalDate = "";
    this._editingOriginalTime = "";
    const past = this.selectedDate < DateUtils.toLocalDateStr();
    if ($("calEditId")) $("calEditId").value = "";
    if ($("calItemType")) $("calItemType").value = past ? "anniversary" : "event";
    if ($("calItemTime")) $("calItemTime").dataset.allDay = "false";
    this.syncAnnualHint();
    if ($("calItemTime")) {
      $("calItemTime").value = "";
      this.syncPickerDisplay($("calItemTime"));
    }
    if ($("calItemTitle")) {
      $("calItemTitle").setCustomValidity("");
      $("calItemTitle").value = "";
    }
    if ($("calItemContent")) $("calItemContent").value = "";
    if ($("calItemDate")) {
      $("calItemDate").value = this.selectedDate;
      this.syncPickerDisplay($("calItemDate"));
    }
    if ($("itemCalendar")) $("itemCalendar").value="";
    if ($("calItemTags")) $("calItemTags").value = "";
    if ($("calItemPriority")) $("calItemPriority").value = "0";
    this.setDurationUi(60);
    if ($("calFormTitle")) $("calFormTitle").textContent = past ? "Yıllık hatırlatıcı ekle" : "Bu Güne Kayıt Ekle";
    if ($("calFormSubmitBtn")) $("calFormSubmitBtn").textContent = "Kaydı Ekle";
    if ($("calFormCancelBtn")) $("calFormCancelBtn").classList.add("is-hidden");
    this.clearTimelineSelection();
  },

  loadForEdit(id) {
    const item = DataStore.getItemById(id);
    if (!item) return;
    this.editingId = item.id;
    this._editingOriginalDate = item.date || this.selectedDate;
    this._editingOriginalTime = item.time || "";
    if ($("calEditId")) $("calEditId").value = item.id;
    if ($("calItemType")) $("calItemType").value = Annual.kind(item) || item.type;
    if ($("calItemTime")) $("calItemTime").dataset.allDay = String(Boolean(Annual.kind(item) && !item.time));
    this.syncAnnualHint();
    if ($("calItemTime")) {
      $("calItemTime").value = item.time;
      this.syncPickerDisplay($("calItemTime"));
    }
    if ($("calItemTitle")) {
      $("calItemTitle").setCustomValidity("");
      $("calItemTitle").value = item.title;
    }
    if ($("calItemContent")) $("calItemContent").value = item.content;
    if ($("calItemDate")) {
      $("calItemDate").value = Annual.startDate(item) || this.selectedDate;
      this.syncPickerDisplay($("calItemDate"));
    }
    if ($("calItemTags")) $("calItemTags").value = item.tags.filter(t=>!CalendarLayers.isTag(t)).join(", ");
    $("itemCalendar").value=item.tags.some(CalendarLayers.isTag)?CalendarLayers.of(item):"";
    if ($("calItemPriority")) $("calItemPriority").value = String(item.priority ?? 0);
    this.setDurationUi(item.durationMin || 60);
    if ($("calFormTitle")) $("calFormTitle").textContent = "Kaydı Düzenle";
    if ($("calFormSubmitBtn")) $("calFormSubmitBtn").textContent = "Güncelle";
    if ($("calFormCancelBtn")) $("calFormCancelBtn").classList.remove("is-hidden");
    $("calItemTitle")?.focus();
  },

  syncAnnualHint() {
    const type = $("calItemType");
    const past = this.selectedDate < DateUtils.toLocalDateStr();
    if (type) {
      for (const option of type.options) {
        if (!Annual.labels[option.value]) option.disabled = option.hidden = past;
      }
      if (past && !Annual.labels[type.value]) type.value = "anniversary";
    }
    const annual = Boolean(Annual.labels[type?.value]);
    if ($("calAnnualHint")) $("calAnnualHint").textContent = type?.value === "anniversary"
      ? "Başlangıç tarihini seç. İlk yıl dönümünden itibaren kaç yıl geçtiğini göstereceğim. Saat seçmezsen 09.00’da hatırlatırım. Değişiklikler tüm yıllara uygulanır."
      : "Her yıl tekrarlanır. Varsayılan saat 09.00. 29 Şubat, artık olmayan yıllarda 28 Şubat’ta hatırlatılır. Değişiklikler tüm yıllara uygulanır.";
    if ($("calItemDate")) $("calItemDate").setAttribute("aria-label",type?.value==="anniversary" ? "Başlangıç tarihi" : "Tarih");
    if ($("calAnnualHint")) $("calAnnualHint").hidden = !annual;
    if ($("calItemDate")) $("calItemDate").min = annual ? "" : DateUtils.toLocalDateStr();
    if ($("calItemTime")) $("calItemTime").placeholder = annual && $("calItemTime").dataset.allDay !== "true" ? "09:00" : "Tüm Gün";
    if ($("calSmartSlotRow")) $("calSmartSlotRow").classList.toggle("is-hidden",past);
  },

  bindForm() {
    $("calItemType")?.addEventListener("change", () => this.syncAnnualHint());
    const onDateOrTimePick = () => this.enforceValidDateTime({ notify: true });
    ["calItemDate", "calItemTime"].forEach((id) => {
      const el = $(id);
      if (!el || el.dataset.pastGuardBound === "1") return;
      el.dataset.pastGuardBound = "1";
      el.addEventListener("change", onDateOrTimePick);
      el.addEventListener("input", onDateOrTimePick);
    });

    const titleInput = $("calItemTitle");
    const titleWarning = "Lütfen bir başlık girin.";
    titleInput?.addEventListener("invalid", (event) => {
      if (titleInput.value.trim()) return;
      event.preventDefault();
      titleInput.setCustomValidity(titleWarning);
      titleInput.focus();
      Toast.show(titleWarning);
    });
    titleInput?.addEventListener("input", () => titleInput.setCustomValidity(""));
    $("calItemForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      let title = $("calItemTitle")?.value.trim() || "";
      if (!title) {
        titleInput.setCustomValidity(titleWarning);
        titleInput.reportValidity();
        return;
      }
      let content = $("calItemContent")?.value.trim() || "";

      const dtTitle = DateTimeParser.extract(title);
      const dtContent = DateTimeParser.extract(content);

      const kind = $("calItemType")?.value || "event";
      const annual = Boolean(Annual.labels[kind]);
      let date = $("calItemDate")?.value || dtTitle.date || dtContent.date || this.selectedDate;
      const time = $("calItemTime")?.value || dtTitle.time || dtContent.time || (annual && $("calItemTime")?.dataset.allDay !== "true" ? "09:00" : "");
      const previous = this.editingId && DataStore.getItemById(this.editingId);
      const source = annual ? Annual.source(kind, date, previous) :
        (Annual.kind(previous) ? "manual" : previous?.source || "manual");

      if (dtTitle.date || dtTitle.time) title = dtTitle.cleanText;
      if (dtContent.date || dtContent.time) content = dtContent.cleanText;

      const nowCheck = new Date();
      const todayCheck = DateUtils.toLocalDateStr(nowCheck);
      const nowTimeCheck = `${DateUtils.pad(nowCheck.getHours())}:${DateUtils.pad(nowCheck.getMinutes())}`;
      if (annual && date && !(previous && date === Annual.startDate(previous) && time === previous.time)) {
        date = Annual.next({date,source,time},todayCheck,nowTimeCheck);
      } else if (annual && previous) {
        date = previous.date;
      }
      if (date && date < todayCheck) {
        Toast.show("Geçmiş tarihe kayıt eklenemez");
        return;
      }
      const unchangedEditTime = Boolean(
        this.editingId && date === this._editingOriginalDate && time === this._editingOriginalTime
      );
      if (date === todayCheck && time && time <= nowTimeCheck && !unchangedEditTime) {
        if ($("calItemTime")) {
          $("calItemTime").value = "";
          this.syncPickerDisplay($("calItemTime"));
        }
        Toast.show("Geçmiş saate kayıt eklenemez — daha ileri bir saat seç");
        return;
      }

      const priority = parseInt($("calItemPriority")?.value || "0", 10) || 0;
      const durationMin = this.getSelectedDurationMin();
      const payload = {
        type: annual ? "event" : kind,
        source,
        ...(previous && previous.title !== title ? {shortLabel:TextUtils.extractShortLabel({title})} : {}),
        title,
        content,
        date,
        time,
        durationMin,
        tags: CalendarLayers.assign(parseTags($("calItemTags")?.value || "")),
        priority,
      };

      if (this.editingId) {
        DataStore.updateItem(this.editingId, payload);
        Toast.show("Takvim kaydı güncellendi");
      } else {
        DataStore.createItem(payload);
        Toast.show(annual ? "Her yıl takviminde · " + date.split("-").reverse().join(".") + " " + (time || "Tüm gün") : "Takvime eklendi");
      }

      const dt = DateUtils.parseLocalDate(date);
      if (dt) {
        this.selectedDate = date;
        this.year = dt.getFullYear();
        this.month = dt.getMonth();
      }
      this.resetForm();
      this.render();
    });
  },

  markToday(button) {
    button.setAttribute("aria-current", "date");
    const ring = document.createElement("span");
    ring.className = "cal-today-ring";
    ring.setAttribute("aria-hidden", "true");
    // Continue the same cycle when a selection rebuilds the grid.
    ring.style.animationDelay = "-" + (performance.now() % 3600) + "ms";
    button.append(ring);
  },

  renderGrid() {
    const grid = $("calendarGrid");
    if (!grid) return;
    this.updateHeaderLabel();

    const map = new Map();
    const from = new Date(this.year,this.month,1);
    from.setDate(1 - (from.getDay()+6)%7);
    DataStore.calendarRange(DateUtils.toLocalDateStr(from), DateUtils.toLocalDateStr(DateUtils.addDays(from,41))).filter(CalendarLayers.visible).forEach((item) => {
      if (!item.date) return;
      if (!map.has(item.date)) map.set(item.date, []);
      map.get(item.date).push(item);
    });
    map.forEach((list, k) => map.set(k, DateUtils.sortByTime(list)));

    const today = DateUtils.toLocalDateStr();
    const first = new Date(this.year, this.month, 1);
    const daysInMonth = new Date(this.year, this.month + 1, 0).getDate();
    const offset = (first.getDay() + 6) % 7;
    const total = Math.ceil((offset + daysInMonth) / 7) * 7;
    const start = new Date(this.year, this.month, 1 - offset);

    const calSettings = DataStore.getUserSettings();
    const calRole = calSettings?.role || "student";
    const calConfig = calSettings?.roleConfig || {};

    const nowForGrid = new Date();
    const gridFrag = document.createDocumentFragment();
    for (let i = 0; i < total; i++) {
      const dt = DateUtils.addDays(start, i);
      const str = DateUtils.toLocalDateStr(dt);
      const inMonth = dt.getMonth() === this.month;
      const dayItems = map.get(str) || [];
      const holiday = !CalendarLayers.hidden.has("Ulusal") && typeof HolidayEngine !== "undefined" ? HolidayEngine.getHolidayForDate(str) : null;

      const calExams = [];
      if (calRole === "student" && Array.isArray(calConfig.exams)) {
        calConfig.exams.forEach((ex) => {
          const s = ex.startDate || ex.date;
          const e = ex.endDate || s;
          if (s && str >= s && str <= e) calExams.push(ex);
        });
      }
      const calExam = calExams[0] || null;

      let calShift = null;
      if (calRole === "employee" && calConfig.shiftMode === "shift") {
        if (Array.isArray(calConfig.shiftOffDates)) {
          const so = calConfig.shiftOffDates.find((x) => x.date === str);
          if (so) calShift = { type: so.type, label: so.label || (so.type === "work" ? "Çalışma" : "Vardiya İzni") };
        }
        if (!calShift && Array.isArray(calConfig.leaveDates)) {
          const lv = calConfig.leaveDates.find((l) => {
            const s = l.startDate || l.date;
            const e = l.endDate || s;
            return str >= s && str <= e;
          });
          if (lv) calShift = { type: "leave", label: lv.title || "Planlı İzin" };
        }
      }

      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "cal-day-cell";
      cell.dataset.date = str;
      if (!inMonth) cell.classList.add("is-outside");
      if (holiday) cell.classList.add("is-holiday");
      if (calExam) cell.classList.add("is-exam");
      if (str < today) cell.classList.add("is-past");
      if (str === today) cell.classList.add("is-today");
      if (str === this.selectedDate) cell.classList.add("is-selected");

      cell.setAttribute("aria-pressed",String(str===this.selectedDate));
      cell.setAttribute("aria-label",[DateUtils.formatLongTurkish(str),holiday?.name,
        ...dayItems.map(item=>this.itemLabel(item)),
        ...calExams.map(item=>item.course),calShift?.label].filter(Boolean).join(", "));

      const top = document.createElement("div");
      top.className = "cal-day-top";
      const numGroup = document.createElement("span");
      numGroup.className = "cal-day-num-group";
      const num = document.createElement("span");
      num.className = "cal-day-num";
      num.textContent = String(dt.getDate());
      numGroup.appendChild(num);
      top.appendChild(numGroup);
      if (dayItems.length > 1) {
        const progress = document.createElement("span");
        progress.className = "day-progress";
        progress.setAttribute("aria-hidden","true");
        progress.textContent = dayItems.filter(item=>item.completed).length + "/" + dayItems.length;
        top.append(progress);
      }

      const hasActiveCriticalItem = dayItems.some((it) => !it.completed && (Number(it.priority) || 0) === 3);
      const hasCriticalExam = calExams.some((ex) => (Number(ex.priority) || 0) === 3);
      if ((hasActiveCriticalItem || hasCriticalExam) && str >= today) {
        cell.classList.add("has-critical");
      }

      cell.appendChild(top);

      if (holiday || calExam || calShift || dayItems.length) {
        const wrap = document.createElement("div");
        wrap.className = "cal-day-items";

        // Pin critical items to the top of the cell so they never collapse into "+N more"
        const orderedDayItems = [...dayItems].sort((a, b) => {
          const aCrit = !a.completed && (Number(a.priority) || 0) === 3 ? 1 : 0;
          const bCrit = !b.completed && (Number(b.priority) || 0) === 3 ? 1 : 0;
          if (aCrit !== bCrit) return bCrit - aCrit;
          return 0;
        });

        const criticalFirst = orderedDayItems.filter((it) => !it.completed && (Number(it.priority) || 0) === 3);
        const nonCritical = orderedDayItems.filter((it) => it.completed || (Number(it.priority) || 0) !== 3);

        const buildItemPill = (it) => {
          const pill = document.createElement("span");
          const prio = Number(it.priority) || 0;
          const timeStateClass = DateUtils.getTimeStateClass(it, nowForGrid);
          const anniversary = Annual.kind(it) === "anniversary";
          const shortWord = anniversary ? it.title : TextUtils.extractShortLabel(it);
          pill.className =
            `cal-pill ${anniversary ? "is-anniversary" : it.type === "event" ? "cal-pill-event" : "cal-pill-note"}` +
            (it.completed ? " is-completed" : "") +
            (!it.completed && prio > 0 ? ` is-prio-${prio}` : "") +
            (timeStateClass ? ` ${timeStateClass}` : "");
          const isPassedGrid = DateUtils.getTimeState(it, nowForGrid).state === "passed";
          const prioTxt = prio === 3 ? " · Kritik" : prio === 2 ? " · Orta" : prio === 1 ? " · Düşük" : "";
          pill.title = it.time
            ? `${it.time}${isPassedGrid ? " (Süresi Geçti)" : ""} · ${Annual.displayTitle(it)}${prioTxt}`
            : `${Annual.displayTitle(it)}${prioTxt}`;
          if (anniversary) pill.title = Annual.labels.anniversary + " · " + pill.title;
          if (!it.completed && prio > 0) {
            const pDot = document.createElement("span");
            pDot.className = `cal-pill-prio-dot prio-${prio}`;
            pDot.setAttribute("aria-hidden", "true");
            pill.appendChild(pDot);
          }
          if (it.time) {
            const tSpan = document.createElement("span");
            tSpan.className = "cal-pill-time";
            tSpan.textContent = it.time;
            const lSpan = document.createElement("span");
            lSpan.className = "cal-pill-label";
            lSpan.textContent = shortWord;
            pill.append(tSpan, lSpan);
          } else {
            const lSpan = document.createElement("span");
            lSpan.className = "cal-pill-label";
            lSpan.textContent = shortWord;
            pill.appendChild(lSpan);
          }
          return pill;
        };

        // Render all exam pills first (up to 2)
        let shownSpecial = 0;
        calExams.slice(0, 2).forEach((ex) => {
          const exPrio = Number(ex.priority) || 0;
          const exPill = document.createElement("span");
          exPill.className = `cal-pill cal-pill-exam${exPrio > 0 ? ` is-prio-${exPrio}` : ""}`;
          const exPrioTxt = exPrio === 3 ? " · Kritik" : exPrio === 2 ? " · Orta" : exPrio === 1 ? " · Düşük" : "";
          exPill.title = `${ex.type}: ${ex.course}${exPrioTxt}`;
          const dotHtml = exPrio > 0 ? `<span class="cal-pill-prio-dot prio-${exPrio}" aria-hidden="true"></span>` : "";
          exPill.innerHTML = `${dotHtml}<span class="cal-pill-label">${escapeHtml(ex.type || "Sınav")}: ${escapeHtml(ex.course)}</span>`;
          wrap.appendChild(exPill);
          shownSpecial += 1;
        });

        const maxTotalPills = 2;
        let usedSlots = shownSpecial;

        
        const shownIds = new Set();
        criticalFirst.forEach((it) => {
          if (usedSlots >= maxTotalPills) return;
          wrap.appendChild(buildItemPill(it));
          shownIds.add(it.id);
          usedSlots += 1;
        });

        if (holiday && usedSlots < maxTotalPills) {
          const hPill = document.createElement("span");
          hPill.className = "cal-pill cal-pill-holiday";
          hPill.textContent = holiday.shortName;
          wrap.appendChild(hPill);
          usedSlots += 1;
        }

        if (calShift && usedSlots < maxTotalPills) {
          const shPill = document.createElement("span");
          shPill.className = `cal-pill ${calShift.type === "work" ? "cal-pill-work" : "cal-pill-shift"}`;
          shPill.title = calShift.label;
          shPill.textContent = calShift.label;
          wrap.appendChild(shPill);
          usedSlots += 1;
        }

        nonCritical.forEach((it) => {
          if (usedSlots >= maxTotalPills) return;
          wrap.appendChild(buildItemPill(it));
          shownIds.add(it.id);
          usedSlots += 1;
        });

        const hiddenItemCount = dayItems.length - shownIds.size;
        if (hiddenItemCount > 0) {
          const more = document.createElement("span");
          more.className = "cal-pill-more";
          more.textContent = `+${hiddenItemCount} daha`;
          wrap.appendChild(more);
        }


        cell.appendChild(wrap);

        // Compact color dots for narrow mobile viewports
        const dotsWrap = document.createElement("div");
        dotsWrap.className = "cal-mobile-dots";
        dotsWrap.setAttribute("aria-hidden", "true");
        const dotClasses = [];
        if (holiday) dotClasses.push("is-holiday");
        if (calExam) dotClasses.push("is-exam");
        if (calShift) dotClasses.push(calShift.type === "work" ? "is-work" : "is-shift");
        dayItems.forEach((it) => {
          const st = DateUtils.getTimeState(it, nowForGrid).state;
          if (it.completed || st === "passed") dotClasses.push("is-done");
          else if (st === "urgent") dotClasses.push("is-urgent");
          else if (st === "soon") dotClasses.push("is-soon");
          else if (Annual.kind(it) === "anniversary") dotClasses.push("is-anniversary");
          else dotClasses.push(it.type === "event" ? "is-event" : "is-note");
        });
        const maxDots = 3;
        dotClasses.slice(0, maxDots).forEach((cls) => {
          const d = document.createElement("span");
          d.className = `cal-m-dot ${cls}`;
          dotsWrap.appendChild(d);
        });
        if (dotClasses.length > maxDots) {
          const mMore = document.createElement("span");
          mMore.className = "cal-m-more";
          mMore.textContent = "+";
          dotsWrap.appendChild(mMore);
        }
        cell.appendChild(dotsWrap);
      }

      if (str === today) this.markToday(cell);
      cell.addEventListener("click", () => {
        if (!inMonth) {
          this.selectedDate = str;
          this.year = dt.getFullYear();
          this.month = dt.getMonth();
          this.resetForm();
          this.render();
          return;
        }
        if (this.selectedDate === str) return;
        const prevSelected = grid.querySelector(".cal-day-cell.is-selected");
        if (prevSelected) prevSelected.classList.remove("is-selected");
        prevSelected?.setAttribute("aria-pressed","false");
        cell.setAttribute("aria-pressed","true");
        cell.classList.add("is-selected");
        this._renderedDate = null;
        this.selectedDate = str;
        this.resetForm();
        this.renderDetail();
        this.refreshSmartSchedule();
        if (window.innerWidth <= 768) this.renderMobileUpcoming();
      });
      gridFrag.appendChild(cell);
    }
    grid.closest(".calendar-layout")?.style.setProperty("--weeks",String(total / 7));
    grid.closest(".calendar-board")?.style.setProperty("--weeks", String(total / 7));
    grid.replaceChildren(gridFrag);
  },

  animateDetailTransition(prevDate) {
    if (!prevDate || prevDate === this.selectedDate) return;
    for (const motion of this._dayMotions || []) motion.cancel();
    this._dayMotions = [];
    const panel = $("dayDetailPanel");
    if (!panel || panel.closest("[data-aurora-gesture],[data-mac-scrolling]") ||
        matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Animate two persistent nodes once. Keep text, glass and scrollbars at their resting styles.
    const offset = this.selectedDate > prevDate ? 5 : -5;
    for (const el of [panel.querySelector(".detail-panel-header"), $("calDayItemsList")]) {
      if (!el?.animate) continue;
      const motion = el.animate([{transform:"translateX("+offset+"px)"},{transform:"none"}],
        {duration:185,easing:"cubic-bezier(.2,.8,.3,1)",iterations:1,fill:"none"});
      this._dayMotions.push(motion);
    }
  },

  renderDetail() {
    const listEl = $("calDayItemsList");
    if (!listEl) return;
    const prevDetailDate = this._lastDetailDate;
    this._lastDetailDate = this.selectedDate;

    const todayStr = DateUtils.toLocalDateStr();
    const isPastDay = this.selectedDate < todayStr;
    const isTodaySelected = this.selectedDate === todayStr;
    const dateLabelEl = $("calSelectedDateLabel");
    if (dateLabelEl) dateLabelEl.textContent = DateUtils.formatLongTurkish(this.selectedDate);
    this.updateHeaderLabel();
    const eyebrowEl = document.querySelector("#dayDetailPanel .detail-eyebrow");
    if (eyebrowEl) {
      let relBadge = "";
      if (isTodaySelected) {
        relBadge = `<span class="detail-today-badge">Bugün</span>`;
      } else {
        const selDt = new Date(this.selectedDate + "T00:00:00");
        const todDt = new Date(todayStr + "T00:00:00");
        const diffDays = Math.round((selDt - todDt) / 86400000);
        if (diffDays === 1) relBadge = `<span class="detail-rel-badge">Yarın</span>`;
        else if (diffDays === -1) relBadge = `<span class="detail-rel-badge">Dün</span>`;
        else if (diffDays > 1 && diffDays <= 14) relBadge = `<span class="detail-rel-badge">${diffDays} gün sonra</span>`;
        else if (diffDays < -1 && diffDays >= -14) relBadge = `<span class="detail-rel-badge">${Math.abs(diffDays)} gün önce</span>`;
      }
      eyebrowEl.innerHTML = `Seçili Gün ${relBadge}`;
    }
    if (!this.editingId && $("calItemDate")) $("calItemDate").value = this.selectedDate;

    // Past dates are valid origins, never retroactive one-off appointments.
    this.syncAnnualHint();
    if (!this.editingId && $("calFormTitle")) {
      $("calFormTitle").textContent = isPastDay ? "Yıllık hatırlatıcı ekle" : "Bu Güne Kayıt Ekle";
    }

    const items = DataStore.getItemsByDate(this.selectedDate).filter(CalendarLayers.visible);
    const countEl = $("calDayItemCount");
    if (countEl) {
      if (!items.length) {
        countEl.textContent = "Serbest gün";
      } else {
        const done = items.filter((it) => Boolean(it.completed)).length;
        const totalMin = items.reduce((sum, it) => sum + (it.time ? (Number(it.durationMin) || 45) : 0), 0);
        const durStr = totalMin >= 60
          ? `${Math.floor(totalMin / 60)}s${totalMin % 60 ? ` ${totalMin % 60}dk` : ""}`
          : (totalMin > 0 ? `${totalMin} dk` : "");
        const countPart = done > 0 ? `${done}/${items.length} tamam` : `${items.length} kayıt`;
        countEl.textContent = durStr ? `${countPart} · ${durStr}` : countPart;
      }
    }

    const calSettings = DataStore.getUserSettings();
    const calRole = calSettings?.role || "student";
    const calConfig = calSettings?.roleConfig || {};

    const holiday = !CalendarLayers.hidden.has("Ulusal") && typeof HolidayEngine !== "undefined" ? HolidayEngine.getHolidayForDate(this.selectedDate) : null;
    const holidayBannerHtml = holiday
      ? `<div class="cal-holiday-banner"><span class="card-dot dot-warm"></span>Resmi Tatil: ${escapeHtml(holiday.name)}</div>`
      : "";

    let examBannerHtml = "";
    if (calRole === "student" && Array.isArray(calConfig.exams)) {
      const dayExams = calConfig.exams.filter((x) => {
        const s = x.startDate || x.date;
        const e = x.endDate || s;
        return s && this.selectedDate >= s && this.selectedDate <= e;
      });
      examBannerHtml = dayExams.map((ex) => {
        const exPrio = Number(ex.priority) || 0;
        const exBadge = exPrio > 0 ? renderPriorityBadge(exPrio) : "";
        return `<div class="cal-exam-banner${exPrio === 3 ? " is-critical-banner" : ""}"><span class="card-dot ${exPrio === 3 ? "dot-danger" : "dot-accent"}"></span><span class="cal-banner-text"><strong>Sınav:</strong> ${escapeHtml(ex.type)} — ${escapeHtml(ex.course)}${ex.time ? ` · ${escapeHtml(ex.time)}` : ""}</span>${exBadge}</div>`;
      }).join("");
    }

    let shiftBannerHtml = "";
    if (calRole === "employee" && calConfig.shiftMode === "shift") {
      const so = Array.isArray(calConfig.shiftOffDates) ? calConfig.shiftOffDates.find((x) => x.date === this.selectedDate) : null;
      if (so) {
        const soPrio = Number(so.priority) || 0;
        shiftBannerHtml = `<div class="cal-shift-banner"><span class="card-dot dot-secondary"></span><span class="cal-banner-text"><strong>Vardiya:</strong> ${escapeHtml(so.label || (so.type === "work" ? "Çalışma Günü" : "Vardiya İzni"))}</span>${soPrio > 0 ? renderPriorityBadge(soPrio) : ""}</div>`;
      } else if (Array.isArray(calConfig.leaveDates)) {
        const lv = calConfig.leaveDates.find((l) => {
          const s = l.startDate || l.date;
          const e = l.endDate || s;
          return this.selectedDate >= s && this.selectedDate <= e;
        });
        if (lv) {
          const lvPrio = Number(lv.priority) || 0;
          shiftBannerHtml = `<div class="cal-shift-banner"><span class="card-dot dot-secondary"></span><span class="cal-banner-text"><strong>Planlı İzin:</strong> ${escapeHtml(lv.title)}</span>${lvPrio > 0 ? renderPriorityBadge(lvPrio) : ""}</div>`;
        }
      }
    }

    const bannersHtml = holidayBannerHtml + examBannerHtml + shiftBannerHtml;

    if (!items.length) {
      const emptyMsg = isPastDay
        ? "Bu geçmiş tarihte kayıtlı bir plan bulunmuyor."
        : "Bu gün için henüz bir kayıt yok. Aşağıdan doğrudan etkinlik veya not ekleyebilirsin.";
      listEl.innerHTML = `${bannersHtml}<p class="placeholder-text">${emptyMsg}</p>`;
      this.animateDetailTransition(prevDetailDate);
      return;
    }

    listEl.innerHTML = bannersHtml;
    const nowDetail = new Date();
    const detailFrag = document.createDocumentFragment();
    items.forEach((item) => {
      const timeStateClass = DateUtils.getTimeStateClass(item, nowDetail);
      const card = document.createElement("div");
      card.className = "day-item-card" + (item.completed ? " is-completed" : "") + (timeStateClass ? ` ${timeStateClass}` : "");

      const top = document.createElement("div");
      top.className = "day-item-top";
      const meta = document.createElement("div");
      meta.className = "day-item-meta";

      if (!item.projection) meta.appendChild(createCompleteButton(item));

      const annualKind = Annual.kind(item);
      const anniversary = annualKind === "anniversary";
      if (anniversary) card.classList.add("is-anniversary");
      const typePill = document.createElement("span");
      typePill.className = `type-pill ${anniversary ? "is-anniversary" : item.type === "event" ? "type-pill-event" : "type-pill-note"}`;
      typePill.textContent = Annual.labels[annualKind] || (item.type === "event" ? "Etkinlik" : "Not");
      const timeInfoDetail = DateUtils.getTimeState(item, nowDetail);
      const timePill = document.createElement("span");
      timePill.className = `time-pill${item.time ? "" : " is-allday"}${timeStateClass ? ` ${timeStateClass}` : ""}`;
      if (item.time && item.durationMin && item.durationMin !== 60) {
        const hrs = Math.floor(item.durationMin / 60);
        const rem = item.durationMin % 60;
        const durLbl = hrs ? (rem ? `${hrs} sa ${rem} dk` : `${hrs} sa`) : `${rem} dk`;
        timePill.textContent = `${item.time} · ${durLbl}`;
      } else {
        timePill.textContent = item.time || "Tüm Gün";
      }
      meta.append(typePill, timePill);

      if (timeInfoDetail.state === "passed" && !item.completed) {
        const expBadge = document.createElement("span");
        expBadge.className = "time-passed-badge";
        expBadge.textContent = "Süresi Geçti";
        meta.appendChild(expBadge);
      }

      const itemPriority = Number(item.priority) || 0;
      if (itemPriority > 0) {
        const badgeHtml = renderPriorityBadge(itemPriority);
        if (badgeHtml) {
          const temp = document.createElement("div");
          temp.innerHTML = badgeHtml;
          if (temp.firstElementChild) meta.appendChild(temp.firstElementChild);
        }
      }

      top.appendChild(meta);
      const actions = createActionButtons(
        !isPastDay || Annual.kind(item) ? () => this.loadForEdit(item.id) : null,
        () => {
          if (Annual.kind(item) && !window.confirm("Bu hatırlatıcı tüm yıllardan silinsin mi?")) return;
          if (this.editingId === item.id) this.resetForm();
          DataStore.deleteItem(item.id);
          Toast.show("Kayıt silindi");
        }
      );
      const editBtn = actions.querySelector(".icon-action-btn:not(.is-danger)");
      if (editBtn && isPastDay && !Annual.kind(item)) editBtn.style.display = "none";
      top.appendChild(actions);

      const title = document.createElement("h4");
      title.className = "day-item-title";
      title.textContent = item.title;
      const milestone = Annual.milestone(item);
      if (milestone) {
        const badge = document.createElement("span");
        badge.className = "anniversary-year";
        badge.textContent = Regions.en() ? (milestone==="Başlangıç" ? "Start" : parseInt(milestone,10)===1 ? "1 year" : parseInt(milestone,10)+" years") : milestone;
        title.append(" ", badge);
      }

      if (item.priority === 3) card.classList.add("redline");

      card.append(top, title);

      if (item.content && item.content !== item.title) {
        const p = document.createElement("p");
        p.className = "day-item-content";
        p.textContent = item.content;
        card.appendChild(p);
      }
      detailFrag.appendChild(card);
    });
    listEl.appendChild(detailFrag);
    this.animateDetailTransition(prevDetailDate);
  },

  renderMobileUpcoming() {
    if (window.innerWidth > 768) return;
    const viewContainer = document.querySelector("#view-calendar .view-container");
    const layoutEl = viewContainer?.querySelector(".calendar-layout");
    if (!viewContainer || !layoutEl) return;

    let card = $("calMobileUpcomingCard");
    if (!card) {
      card = document.createElement("section");
      card.id = "calMobileUpcomingCard";
      card.className = "cal-mobile-upcoming";
      card.setAttribute("aria-label", "Yaklaşan etkinlikler");
      card.innerHTML = `
        <div class="card-header">
          <div class="card-title-group">
            <span class="card-dot dot-accent"></span>
            <h3 class="card-title">Yaklaşan Etkinlikler</h3>
          </div>
          <span class="card-badge" id="calMobileUpcomingCount">0 kayıt</span>
        </div>
        <div class="cal-upcoming-list" id="calMobileUpcomingList"></div>
      `;
      layoutEl.insertAdjacentElement("afterend", card);
    }

    const listEl = $("calMobileUpcomingList");
    const countEl = $("calMobileUpcomingCount");
    if (!listEl) return;

    const now = new Date();
    const todayStr = DateUtils.toLocalDateStr(now);
    const tomorrowStr = DateUtils.toLocalDateStr(DateUtils.addDays(now, 1));
    const TR_MONTHS_SHORT = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
    const TR_DAYS_SHORT = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

    const entries = DataStore.getAllItems().filter(CalendarLayers.visible)
      .filter((it) => it.date && !it.completed && !DateUtils.isTimePassed(it, now))
      .map((it) => ({
        kind: it.type === "event" ? "event" : "note",
        title: Annual.displayTitle(it),
        date: it.date,
        time: it.time || "",
        priority: Number(it.priority) || 0,
        item: it,
      }));

    const calSettings = DataStore.getUserSettings();
    if (calSettings?.role === "student" && Array.isArray(calSettings?.roleConfig?.exams)) {
      calSettings.roleConfig.exams.forEach((ex) => {
        const s = ex.startDate || ex.date || "";
        const e = ex.endDate || s;
        if (!s || e < todayStr) return;
        const targetDate = s < todayStr ? todayStr : s;
        entries.push({
          kind: "exam",
          title: `${ex.type || "Sınav"}: ${ex.course || ""}`.trim(),
          date: targetDate,
          time: ex.time || "",
          priority: Number(ex.priority) || 0,
          item: null,
        });
      });
    }

    entries.sort((a, b) => {
      const dc = a.date.localeCompare(b.date);
      if (dc !== 0) return dc;
      const tc = (a.time || "99:99").localeCompare(b.time || "99:99");
      if (tc !== 0) return tc;
      return (b.priority || 0) - (a.priority || 0);
    });

    const MAX_SHOW = 6;
    if (countEl) {
      countEl.textContent = entries.length > MAX_SHOW
        ? `${MAX_SHOW} / ${entries.length} kayıt`
        : `${entries.length} kayıt`;
    }

    if (!entries.length) {
      listEl.innerHTML = `<p class="placeholder-text">Yaklaşan tarihli bir etkinlik veya not bulunmuyor.</p>`;
      return;
    }

    const frag = document.createDocumentFragment();
    entries.slice(0, MAX_SHOW).forEach((entry) => {
      const dt = DateUtils.parseLocalDate(entry.date);
      const dowLabel = dt ? TR_DAYS_SHORT[dt.getDay()] : "";
      let dateMain = "";
      if (entry.date === todayStr) dateMain = "Bugün";
      else if (entry.date === tomorrowStr) dateMain = "Yarın";
      else if (dt) dateMain = `${dt.getDate()} ${TR_MONTHS_SHORT[dt.getMonth()]}`;

      const timeStateClass = entry.item ? DateUtils.getTimeStateClass(entry.item, now) : "";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-upcoming-item" + (entry.date === this.selectedDate ? " is-selected-day" : "");
      btn.addEventListener("click", () => {
        this.focusDate(entry.date);
        $("dayDetailPanel")?.scrollIntoView({ behavior: "smooth", block: "start" });
      });

      const dateBox = document.createElement("span");
      dateBox.className = "cal-upcoming-date" + (entry.date === todayStr ? " is-today" : "");
      dateBox.innerHTML = `<strong>${escapeHtml(dateMain)}</strong><small>${escapeHtml(dowLabel)}</small>`;

      const mid = document.createElement("span");
      mid.className = "cal-upcoming-main";
      const dot = document.createElement("span");
      dot.className = `card-dot ${entry.kind === "note" ? "dot-secondary" : "dot-accent"}`;
      const titleEl = document.createElement("span");
      titleEl.className = "cal-upcoming-title";
      titleEl.textContent = entry.title;
      if (Annual.kind(entry.item) === "anniversary") {
        dot.className = "anniversary-mark";
        btn.setAttribute("aria-label", dateMain + ", " + this.itemLabel(entry.item));
      }
      mid.append(dot, titleEl);

      const right = document.createElement("span");
      right.className = "cal-upcoming-right";
      if (entry.priority > 0) {
        const prioHtml = renderPriorityBadge(entry.priority);
        if (prioHtml) {
          const temp = document.createElement("span");
          temp.innerHTML = prioHtml;
          if (temp.firstElementChild) right.appendChild(temp.firstElementChild);
        }
      }
      const timeEl = document.createElement("span");
      timeEl.className = `plan-mini-time${entry.time ? "" : " is-allday"}${timeStateClass ? ` ${timeStateClass}` : ""}`;
      timeEl.textContent = entry.time || "Tüm Gün";
      right.appendChild(timeEl);

      btn.append(dateBox, mid, right);
      frag.appendChild(btn);
    });

    listEl.replaceChildren(frag);
  },

  weekStart() {
    const day = DateUtils.parseLocalDate(this.selectedDate) || new Date();
    return DateUtils.addDays(day,-((day.getDay()+6)%7));
  },

  renderWeek() {
    const start = this.weekStart();
    const items = new Map();
    for (const item of DataStore.calendarRange(DateUtils.toLocalDateStr(start), DateUtils.toLocalDateStr(DateUtils.addDays(start,6))).filter(CalendarLayers.visible)) {
      if (!item.date) continue;
      if (!items.has(item.date)) items.set(item.date, []);
      items.get(item.date).push(item);
    }
    let strip = $("northWeek"), agenda = $("northAgenda");
    if (!strip) {
      strip = document.createElement("div");
      strip.id = "northWeek";
      strip.setAttribute("aria-label","Haftanın günleri");
      document.querySelector("#view-calendar .calendar-layout").before(strip);
      agenda = document.createElement("div");
      agenda.id = "northAgenda";
      $("calendarGrid").after(agenda);
      const select = event => {
        const day = event.target.closest("button[data-date]")?.dataset.date;
        if (day && day !== this.selectedDate) this.focusDate(day);
      };
      strip.addEventListener("click",select);
      agenda.addEventListener("click",select);
    }
    const node = (name,text) => {
      const el = document.createElement(name);
      if (text != null) el.textContent = text;
      return el;
    };
    const days = document.createDocumentFragment(), rows = document.createDocumentFragment();
    const today = DateUtils.toLocalDateStr();
    const active = document.activeElement?.closest("#northWeek button,#northAgenda button");
    const returnFocus = active?.parentNode;
    let count = 0;
    for (let i=0; i<7; i++) {
      const date = DateUtils.addDays(start,i), key = DateUtils.toLocalDateStr(date);
      const list = items.get(key) || [];
      const name = DateUtils._weekday.format(date);
      const button = node("button");
      button.type = "button";
      button.dataset.date = key;
      button.setAttribute("aria-pressed",String(key===this.selectedDate));
      button.setAttribute("aria-label",DateUtils.formatLongTurkish(key)+", "+list.length+" plan");
      const marks = node("span");
      for (const item of list.slice(0,4)) {
        const mark = node("i");
        mark.className = item.type==="note"?"note":item.priority>=2?"urgent":"";
        if (Annual.kind(item) === "anniversary") mark.classList.add("is-anniversary");
        marks.append(mark);
      }
      const short = node("small",["Pzt","Sal","Çar","Per","Cum","Cmt","Paz"][i]);
      short.className = "week-short";
      button.append(node("small",name),short,node("b",date.getDate()),marks);
      const caption = node("small",list.length ? list.length+" plan" : "Boş");
      caption.className = "week-count";
      button.append(caption);
      if (key === today) this.markToday(button);
      days.append(button);
      if (!list.length) continue;
      const row = node("button");
      row.type = "button";
      row.dataset.date = key;
      row.setAttribute("aria-pressed", String(key===this.selectedDate));
      row.append(node("strong",date.getDate()+" "+name));
      const group = node("span");
      for (const item of list.sort((a,b)=>a.time.localeCompare(b.time))) {
        const entry = node("span");
        entry.append(node("time",item.time||"Tüm gün"),node(item.completed?"s":"span",Annual.displayTitle(item)));
        if (Annual.kind(item) === "anniversary") {
          entry.className = "is-anniversary";
          entry.title = this.itemLabel(item);
        }
        group.append(entry);
        count++;
      }
      row.append(group);
      rows.append(row);
    }
    Array.from(strip.children).forEach((ch) => {
      if (!ch.classList.contains("lg-lens")) ch.remove();
    });
    strip.appendChild(days);
    agenda.replaceChildren(node("h3",count ? "Haftanın planları · "+count : "Bu hafta henüz plan yok"),rows);
    if (returnFocus) returnFocus.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
  },


  mountSmartControls() {
    // Month / Daily Timeline mode switcher
    const calTodayBtn = $("calTodayBtn");
    if (calTodayBtn && !$("calModeSwitcher")) {
      const sw = document.createElement("div");
      sw.id = "calModeSwitcher";
      sw.className = "cal-mode-switcher";
      sw.setAttribute("role", "tablist");
      sw.innerHTML = `
        <button type="button" class="cal-mode-btn is-active" data-cal-mode="month" role="tab" aria-selected="true">Ay</button>
        <button type="button" class="cal-mode-btn" data-cal-mode="week" role="tab" aria-selected="false">Hafta</button>
        <button type="button" class="cal-mode-btn" data-cal-mode="timeline" role="tab" aria-selected="false">Gün</button>
      `;
      calTodayBtn.insertAdjacentElement("beforebegin", sw);
      sw.querySelectorAll("[data-cal-mode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const m = btn.dataset.calMode;
          if (!m || m === this.viewMode) return;
          if (this.viewMode === "month" && m !== "month") {
            const date = DateUtils.parseLocalDate(this.selectedDate);
            if (date.getMonth() !== this.month || date.getFullYear() !== this.year) {
              this.selectedDate = DateUtils.toLocalDateStr(new Date(this.year,this.month,1));
              this.resetForm();
            }
          }
          const reuseDay = this._renderedDate === this.selectedDate && !ViewScheduler.dirty.calendar;
          this.viewMode = m;

          if (!reuseDay) return this.render();
          // Keep the selected day's list, draft form and schedule. Only mount the newly visible panel.
          this.syncCalendarModeUi();
          if (m === "timeline") this.renderTimeline(this._lastScheduleData);
          if (m === "month" && this._gridDirty) {
            this.renderGrid();
            this._gridDirty = false;
          }
        });
      });
    }

    // Daily Timeline pane mounted below month grid
    const grid = $("calendarGrid");
    if (grid && !$("calTimelinePane")) {
      const pane = document.createElement("div");
      pane.id = "calTimelinePane";
      pane.className = "cal-timeline-pane is-hidden";
      grid.insertAdjacentElement("afterend", pane);
    }

    // Duration selector (30m - 16h) and auto-slot action
    const form = $("calItemForm");
    if (form && !$("calSmartSlotRow")) {
      const smartRow = document.createElement("div");
      smartRow.id = "calSmartSlotRow";
      smartRow.className = "cal-smart-slot-row";
      smartRow.innerHTML = `
        <select id="calItemDuration" class="field-input cal-duration-select" aria-label="Süre">
          <option value="15">15 dk</option>
          <option value="25">25 dk</option>
          <option value="30">30 dk</option>
          <option value="45">45 dk</option>
          <option value="60" selected>1 saat</option>
          <option value="90">1.5 saat</option>
          <option value="120">2 saat</option>
          <option value="180">3 saat</option>
          <option value="240">4 saat</option>
          <option value="300">5 saat</option>
          <option value="360">6 saat</option>
          <option value="480">8 saat</option>
          <option value="720">12 saat</option>
          <option value="custom">Özel...</option>
        </select>
        <div id="calDurationCustomWrap" class="cal-duration-custom is-hidden">
          <input type="number" id="calItemDurationCustom" class="field-input" min="0.5" max="16" step="0.5" value="2.5" aria-label="Özel süre (saat)" />
          <span>sa</span>
        </div>
        <button type="button" id="calAutoSlotBtn" class="btn-soft cal-auto-slot-btn" title="Mevcut planların, sınav/vardiya düzenin ve 15 dk nefes payına göre en iyi boş saati bul">
          ${AURORA_ICONS.sparkle}<span>Uygun Saate Yerleştir</span>
        </button>
      `;
      const submitBtn = $("calFormSubmitBtn");
      const actionsRow = submitBtn?.parentElement;
      if (actionsRow && actionsRow !== form) {
        actionsRow.insertAdjacentElement("beforebegin", smartRow);
      } else if (submitBtn) {
        submitBtn.insertAdjacentElement("beforebegin", smartRow);
      } else {
        form.appendChild(smartRow);
      }

      $("calItemDuration")?.addEventListener("change", (e) => {
        const isCustom = e.target.value === "custom";
        $("calDurationCustomWrap")?.classList.toggle("is-hidden", !isCustom);
        if (isCustom) $("calItemDurationCustom")?.focus();
      });

      $("calAutoSlotBtn")?.addEventListener("click", async () => {
        const btn = $("calAutoSlotBtn");
        if (!btn || btn.disabled) return;
        const origHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = `<span class="inline-spinner"></span>Hesaplanıyor...`;
        try {
          await DataStore.whenWritesSettled();
          const durationMin = this.getSelectedDurationMin();
          const date = $("calItemDate")?.value || this.selectedDate;
          const priority = parseInt($("calItemPriority")?.value || "0", 10) || 0;
          const data = await AuroraApi.schedule.autoSlot({
            durationMin,
            date,
            priority,
            excludeId: this.editingId || "",
          });
          if (data && data.ok && data.slot) {
            const s = data.slot;
            if ($("calItemDate")) {
              $("calItemDate").value = s.date;
              this.syncPickerDisplay($("calItemDate"));
            }
            if ($("calItemTime")) {
              $("calItemTime").value = s.time;
              this.syncPickerDisplay($("calItemTime"));
            }
            Toast.show(`Uygun saat bulundu: ${DateUtils.formatFriendlyTurkish(s.date)} ${s.time}–${s.endTime} (${s.reason})`);
          } else {
            Toast.show("Uygun boş saat hesaplanamadı");
          }
        } catch (_) {
          Toast.show("Saat hesaplanırken hata oluştu");
        } finally {
          btn.disabled = false;
          btn.innerHTML = origHtml;
        }
      });
    }
  },

  updateHeaderLabel() {
    const todayBtn = $("calTodayBtn");
    if (todayBtn) {
      const nowDt = new Date();
      const todayStr = DateUtils.toLocalDateStr(nowDt);
      const isSameMonth = this.year === nowDt.getFullYear() && this.month === nowDt.getMonth();
      const onToday = this.selectedDate === todayStr && (this.viewMode !== "month" || isSameMonth);
      todayBtn.classList.toggle("is-today-active", onToday);
      todayBtn.setAttribute("aria-pressed", String(onToday));
    }
    const labelEl = $("calMonthLabel");
    const prevBtn = $("calPrevBtn");
    const nextBtn = $("calNextBtn");
    const isTl = this.viewMode === "timeline";
    if (this.viewMode === "week") {
      const start = this.weekStart(), end = DateUtils.addDays(start,6);
      const label = date => date.getDate()+" "+TR_MONTHS[date.getMonth()].slice(0,3);
      labelEl.textContent = label(start) + " – " + label(end);
      labelEl.classList.remove("is-timeline-date");
      for (const [button,title] of [[prevBtn,"Önceki hafta"],[nextBtn,"Sonraki hafta"]]) {
        button.title = title;
        button.setAttribute("aria-label",title);
      }
      return;
    }
    if (labelEl) {
      labelEl.textContent = isTl
        ? DateUtils.formatLongTurkish(this.selectedDate)
        : `${TR_MONTHS[this.month]} ${this.year}`;
      labelEl.classList.toggle("is-timeline-date", isTl);
    }
    if (prevBtn) {
      prevBtn.title = isTl ? "Önceki Gün" : "Önceki Ay";
      prevBtn.setAttribute("aria-label", isTl ? "Önceki Gün" : "Önceki Ay");
    }
    if (nextBtn) {
      nextBtn.title = isTl ? "Sonraki Gün" : "Sonraki Ay";
      nextBtn.setAttribute("aria-label", isTl ? "Sonraki Gün" : "Sonraki Ay");
    }
  },

  syncCalendarModeUi() {
    document.querySelectorAll("#view-calendar [data-cal-mode]").forEach((button) => {
      const active = button.dataset.calMode === this.viewMode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    });
    const grid = $("calendarGrid");
    const weekdays = grid?.previousElementSibling;
    const timeline = $("calTimelinePane");
    const legend = document.querySelector("#view-calendar .calendar-legend");
    const isTl = this.viewMode === "timeline";
    const week = this.viewMode === "week";
    $("view-calendar").dataset.mode = this.viewMode;
    $("view-calendar").querySelector(".view-title").textContent = week ? "Haftalık akış" : isTl ? "Günlük akış" : "Takvim";
    if (week) this.renderWeek();
    $("northWeek")?.classList.toggle("is-hidden", !week);
    $("northAgenda")?.classList.toggle("is-hidden", !week);
    if (grid) grid.classList.toggle("is-hidden", isTl || week);
    if (weekdays && weekdays.classList.contains("calendar-weekdays")) {
      weekdays.classList.toggle("is-hidden", isTl || week);
    }
    if (legend) legend.classList.toggle("is-hidden", isTl || week);
    if (timeline) timeline.classList.toggle("is-hidden", !isTl);
    this.updateHeaderLabel();
    if (typeof AmbientAiManager !== "undefined") AmbientAiManager.renderCalendarBar();
  },

};
