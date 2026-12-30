/**
 * Aurora — Akıllı Türkiye Resmi Tatil / Köprü İzin Hesaplayıcı ve Dinamik Rol Motoru
 * 0 Token, saf JavaScript — DataStore, DateUtils, CalendarView, Router ve Toast ile entegre.
 */

const ROLE_CONFIG = {
  employee: {
    holidaysTitle: "Yıllık İzin Fırsatları",
    holidaysSubtitle: "Resmi tatilleri hafta sonlarıyla birleştirerek maksimum izin verimi al.",
    homeCardTitle: "Yaklaşan İzin Fırsatı",
    addBtn: "Tatili Takvime Ekle",
    addZeroBtn: "Tatili Takvime Ekle",
    addedBtn: "Takvime Eklendi",
    eventPrefix: "Yıllık İzin",
    zeroPrefix: "Tatil Planı",
    chips: [
      { label: "Bu haftanın toplantı ve iş özeti", text: "Bu haftanın toplantı ve iş özeti", tone: "chip-secondary" },
      { label: "Yarın 10:00 ekip toplantısı notları", text: "Yarın 10:00 ekip toplantısı notları", tone: "chip-warm" },
    ],
  },
  student: {
    holidaysTitle: "Tatil & Mola Fırsatları",
    holidaysSubtitle: "Resmi tatil dönemlerinde verimli dinlenme ve çalışma molalarını planla.",
    homeCardTitle: "Yaklaşan Tatil Fırsatı",
    addBtn: "Tatili Takvime Ekle",
    addZeroBtn: "Tatili Takvime Ekle",
    addedBtn: "Takvime Eklendi",
    eventPrefix: "Tatil Molası",
    zeroPrefix: "Tatil Molası",
    chips: [
      { label: "Bu haftanın ders ve ödev özeti", text: "Bu haftanın ders ve ödev özeti", tone: "chip-secondary" },
      { label: "Vize/final çalışma programı oluştur", text: "Yarın 09:30 vize/final çalışma programı oluştur", tone: "chip-warm" },
    ],
  },
  freelancer: {
    holidaysTitle: "Esnek Tatil Fırsatları",
    holidaysSubtitle: "Teslim tarihlerini resmi tatillere göre dengele ve dinlenme blokları aç.",
    homeCardTitle: "Yaklaşan Tatil Fırsatı",
    addBtn: "Tatili Takvime Ekle",
    addZeroBtn: "Tatili Takvime Ekle",
    addedBtn: "Takvime Eklendi",
    eventPrefix: "Tatil Bloğu",
    zeroPrefix: "Tatil Bloğu",
    chips: [
      { label: "Bu haftanın proje ve teslim özeti", text: "Bu haftanın proje ve teslim özeti", tone: "chip-secondary" },
      { label: "Müşteri teslimi sonrası mola planla", text: "Yarın 14:00 müşteri teslimi ve mola planı", tone: "chip-warm" },
    ],
  },
};

const TR_DOW_NAMES = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];

function formatLeaveNumber(num) {
  return Number.isInteger(num) ? String(num) : Number(num).toFixed(1).replace(/\.0$/, "");
}

function formatYearLocative(year) {
  const y = Number(year);
  const last = y % 10;
  const lastTwo = y % 100;
  let suffix = "'de";
  if (last === 6 || last === 9) suffix = "'da";
  else if (last === 3 || last === 4 || last === 5) suffix = "'te";
  else if (last === 1 || last === 2 || last === 7 || last === 8) suffix = "'de";
  else {
    if (lastTwo === 10 || lastTwo === 30 || lastTwo === 90) suffix = "'da";
    else if (lastTwo === 40 || lastTwo === 60) suffix = "'ta";
    else if (lastTwo === 70) suffix = "'te";
    else suffix = "'de";
  }
  return `${y}${suffix}`;
}

function isYearPast(year) {
  const todayStr = DateUtils.toLocalDateStr();
  const todayDt = DateUtils.parseLocalDate(todayStr);
  if (!todayDt) return false;

  if (typeof HolidayEngine !== "undefined") {
    HolidayEngine.ensureYear(year);
  }
  const yearGroups =
    (typeof HolidayEngine !== "undefined" && HolidayEngine.groupsByYear.get(Number(year))) ||
    generateHolidayGroupsForYear(year);
  if (!yearGroups.length) return false;

  return yearGroups.every((g) => {
    const endDt = DateUtils.parseLocalDate(g.days[g.days.length - 1].date);
    return endDt && endDt < todayDt;
  });
}

function generateHolidayGroupsForYear(year) { return Regions.groups(Number(year)); }

// Measure real line wrapping after layout and font changes. Short descriptions stay plain text.
function bindHolidayDescriptions(grid) {
  const hover=matchMedia("(hover:hover) and (pointer:fine)");
  const motion=matchMedia("(prefers-reduced-motion:no-preference)");
  const handlers=new WeakMap();
  const observer=new ResizeObserver(entries=>{
    for(const entry of entries)handlers.get(entry.target)?.();
  });
  const cleanup=[];
  for(const info of grid.querySelectorAll(".holiday-leave-info")){
    const card=info.closest(".holiday-card");
    let more=false,open=false,timer,animation;
    function show(next){
      if(!more || open===next)return;
      const before=info.offsetHeight;
      animation?.cancel();
      open=next;
      info.setAttribute("aria-expanded",String(open));
      const after=info.offsetHeight;
      if(motion.matches && before!==after && info.animate){
        animation=info.animate([{height:before+"px",overflow:"hidden"},{height:after+"px",overflow:"hidden"}],
          {duration:165,easing:"cubic-bezier(.2,.75,.3,1)"});
      }
    }
    let lastWidth=0;
    function measure(force=false){
      const width=info.clientWidth;
      if(!width || (!force && lastWidth===width))return;
      lastWidth=width;
      const limit=parseFloat(getComputedStyle(info).lineHeight)*2+2;
      let wraps=info.scrollHeight>limit;
      // WebKit may report only the clamped lines. Check the full layout once per width.
      if(!wraps && !open && info.clientHeight>=limit-4){
        const probe=info.cloneNode(true);
        probe.removeAttribute("id");
        probe.removeAttribute("tabindex");
        probe.setAttribute("aria-hidden","true");
        probe.style.cssText="position:absolute;visibility:hidden;pointer-events:none;display:block;-webkit-line-clamp:unset;height:auto;width:"+width+"px";
        card.append(probe);
        wraps=probe.scrollHeight>limit;
        probe.remove();
      }
      if(wraps===more)return;
      more=wraps;
      if(more){
        info.setAttribute("role","button");
        info.tabIndex=0;
        info.setAttribute("aria-expanded",String(open));
      }else{
        open=false;
        info.removeAttribute("role");
        info.removeAttribute("aria-expanded");
        info.removeAttribute("tabindex");
      }
    }
    handlers.set(info,measure);
    observer.observe(info);
    card.addEventListener("pointerenter",e=>{
      if(e.pointerType!=="mouse" || !hover.matches || !more)return;
      clearTimeout(timer);
      timer=setTimeout(()=>{
        if(card.matches(":hover") && !card.querySelector(".holiday-action-btn:hover"))show(true);
      },100);
    });
    card.addEventListener("pointerleave",e=>{
      clearTimeout(timer);
      if(e.pointerType==="mouse" && hover.matches)show(false);
    });
    info.addEventListener("click",()=>{clearTimeout(timer);show(!open)});
    info.addEventListener("keydown",e=>{
      if(!more||e.repeat||![" ","Enter","Escape"].includes(e.key))return;
      e.preventDefault();clearTimeout(timer);
      show(e.key!=="Escape"&&!open);
    });
    cleanup.push(()=>{clearTimeout(timer);animation?.cancel()});
  }
  document.fonts?.ready.then(()=>grid.querySelectorAll(".holiday-leave-info").forEach(el=>handlers.get(el)?.(true)));
  return ()=>{observer.disconnect();cleanup.forEach(fn=>fn())};
}

const HolidayEngine = {
  dayMap: new Map(),
  groupsByYear: new Map(),
  activeYearFilter: "upcoming",

  ensureYear(year) {
    const yr = Number(year);
    if (!yr || Number.isNaN(yr)) return;
    if (this.groupsByYear.has(yr)) return;

    const groups = generateHolidayGroupsForYear(yr);
    this.groupsByYear.set(yr, groups);

    groups.forEach((group) => {
      group.days.forEach((d) => {
        const existing = this.dayMap.get(d.date);
        if (!existing) {
          this.dayMap.set(d.date, {
            date: d.date,
            type: d.type,
            planningType: group.visibleOnly ? null : d.type,
            planningName: group.visibleOnly ? "" : group.name,
            name: d.label || group.name,
            shortName: d.type === "half" ? `${group.shortName} (½)` : group.shortName,
            groupIds: [group.id],
          });
        } else {
          if (!group.visibleOnly && !existing.planningName.includes(group.name)) existing.planningName=[existing.planningName,group.name].filter(Boolean).join(" & ");
          if (!group.visibleOnly && (!existing.planningType || d.type === "full")) existing.planningType=d.type;
          if (d.type === "full") existing.type = "full";
          if (!existing.name.includes(group.name)) existing.name += ` & ${group.name}`;
          if (!existing.shortName.includes(group.shortName)) existing.shortName += ` & ${group.shortName}`;
          existing.groupIds.push(group.id);
        }
      });
    });
  },

  _buildDayMap() {
    const baseYear = new Date().getFullYear();
    for (let y = baseYear; y <= baseYear + 3; y++) {
      this.ensureYear(y);
    }
  },

  getHolidayForDate(dateStr) {
    if (!dateStr || typeof dateStr !== "string") return null;
    const yr = Number(dateStr.slice(0, 4));
    if (yr) this.ensureYear(yr);
    return this.dayMap.get(dateStr) || null;
  },

  getRoleConfig() {
    const role = typeof DataStore !== "undefined" ? (DataStore.getUserSettings()?.role || "student") : "student";
    return ROLE_CONFIG[role] || ROLE_CONFIG.student;
  },

  isExamClash(holiday) {
    const settings = typeof DataStore !== "undefined" ? DataStore.getUserSettings() : null;
    if (settings?.role !== "student") return false;
    const exams = settings?.roleConfig?.exams;
    if (!Array.isArray(exams) || !exams.length) return false;

    const hStart = holiday.bridge?.startDate || holiday.startDate;
    const hEnd = holiday.bridge?.endDate || holiday.endDate;
    if (!hStart || !hEnd) return false;

    return exams.some((ex) => {
      const exStart = ex.startDate || ex.date;
      const exEnd = ex.endDate || exStart;
      if (!exStart) return false;
      return !(hEnd < exStart || hStart > exEnd);
    });
  },

  _dayLeaveCost(dateObj) {
    const dateStr = DateUtils.toLocalDateStr(dateObj);
    const settings = typeof DataStore !== "undefined" ? DataStore.getUserSettings() : null;
    const role = settings?.role || "student";
    const roleConfig = settings?.roleConfig || {};

    if (role === "student" && Array.isArray(roleConfig.exams)) {
      const isExamDay = roleConfig.exams.some((ex) => {
        const s = ex.startDate || ex.date;
        const e = ex.endDate || s;
        return dateStr >= s && dateStr <= e;
      });
      if (isExamDay) return 999;
    }

    const holidayInfo = this.getHolidayForDate(dateStr);
    if (holidayInfo?.planningType) {
      if (holidayInfo.planningType === "half") {
        const dow = dateObj.getDay();
        if (dow === 0 || dow === 6) return 0;
        return 0.5;
      }
      return 0;
    }

    if (role === "employee") {
      const shiftMode = roleConfig.shiftMode || "fixed";
      if (shiftMode === "shift") {
        if (Array.isArray(roleConfig.shiftOffDates)) {
          const shiftEntry = roleConfig.shiftOffDates.find((so) => so.date === dateStr);
          if (shiftEntry) return shiftEntry.type === "work" ? 1 : 0;
        }
        if (Array.isArray(roleConfig.leaveDates)) {
          const inLeave = roleConfig.leaveDates.some((lv) => {
            const s = lv.startDate || lv.date;
            const e = lv.endDate || s;
            return dateStr >= s && dateStr <= e;
          });
          if (inLeave) return 0;
        }
      }

      const weeklyOffDays =
        Array.isArray(roleConfig.weeklyOffDays) && roleConfig.weeklyOffDays.length
          ? roleConfig.weeklyOffDays.map(Number)
          : [0, 6];
      const dow = dateObj.getDay();
      return weeklyOffDays.includes(dow) ? 0 : 1;
    }

    const dow = dateObj.getDay();
    if (dow === 0 || dow === 6) return 0;
    return 1;
  },

  _diffDays(a, b) {
    const ms =
      Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) -
      Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    return Math.round(ms / 86400000);
  },

  // A year's holiday groups are immutable. Leave costs depend on the role and schedule.
  _bridges: new WeakMap(),
  _bridgeProfile: "",
  computeBridge(group) {
    const settings = DataStore.getUserSettings();
    const profile = JSON.stringify([settings.role, settings.roleConfig]);
    if (profile !== this._bridgeProfile) {
      this._bridgeProfile = profile;
      this._bridges = new WeakMap();
    }
    if (this._bridges.has(group)) return this._bridges.get(group);
    const bridge = this._computeBridge(group);
    this._bridges.set(group, bridge);
    return bridge;
  },

  _computeBridge(group) {
    if (!this.dayMap.size) this._buildDayMap();

    const firstDt = DateUtils.parseLocalDate(group.days[0].date);
    const lastDt = DateUtils.parseLocalDate(group.days[group.days.length - 1].date);

    const costs = new Map();
    const costOn = dt => {
      const key = dt.getTime();
      if (!costs.has(key)) costs.set(key, this._dayLeaveCost(dt));
      return costs.get(key);
    };
    const expandFreeBack = (dt) => {
      let cur = dt;
      for (let i = 0; i < 366 && costOn(DateUtils.addDays(cur, -1)) === 0; i++) {
        cur = DateUtils.addDays(cur, -1);
      }
      return cur;
    };

    const expandFreeForward = (dt) => {
      let cur = dt;
      for (let i = 0; i < 366 && costOn(DateUtils.addDays(cur, 1)) === 0; i++) {
        cur = DateUtils.addDays(cur, 1);
      }
      return cur;
    };

    const fullDays = group.days.filter((d) => d.type === "full");
    const baseStart = DateUtils.parseLocalDate((fullDays[0] || group.days[0]).date);
    const baseEnd = DateUtils.parseLocalDate((fullDays[fullDays.length - 1] || group.days[group.days.length - 1]).date);
    const natStart = expandFreeBack(baseStart);
    const natEnd = expandFreeForward(baseEnd);
    const naturalTotal = this._diffDays(natStart, natEnd) + 1;

    let best = {
      startDate: DateUtils.toLocalDateStr(natStart),
      endDate: DateUtils.toLocalDateStr(natEnd),
      totalDays: naturalTotal,
      leaveTotal: 0,
      leaveDays: [],
    };

    const MAX_LEAVE = 2.5;
    const evaluateWindow = (rawStart, rawEnd) => {
      const ws = expandFreeBack(rawStart);
      const we = expandFreeForward(rawEnd);
      const totalDays = this._diffDays(ws, we) + 1;

      const leaveDays = [];
      let leaveTotal = 0;
      for (let i = 0; i < totalDays; i++) {
        const cur = DateUtils.addDays(ws, i);
        const cost = costOn(cur);
        if (cost > 0) {
          leaveTotal += cost;
          leaveDays.push({ date: DateUtils.toLocalDateStr(cur), amount: cost });
        }
      }

      if (leaveTotal > MAX_LEAVE) return;

      const isMeaningfulBridge = leaveTotal === 0 || totalDays - naturalTotal > leaveTotal;
      if (!isMeaningfulBridge) return;

      if (
        totalDays > best.totalDays ||
        (totalDays === best.totalDays && leaveTotal < best.leaveTotal)
      ) {
        best = {
          startDate: DateUtils.toLocalDateStr(ws),
          endDate: DateUtils.toLocalDateStr(we),
          totalDays,
          leaveTotal,
          leaveDays,
        };
      }
    };

    for (let back = 0; back <= 2; back++) {
      for (let fwd = 0; fwd <= 2; fwd++) {
        evaluateWindow(DateUtils.addDays(firstDt, -back), DateUtils.addDays(lastDt, fwd));
      }
    }

    return best;
  },

  getEnrichedHolidays(filterYear = null) {
    const todayStr = DateUtils.toLocalDateStr();
    const todayDt = DateUtils.parseLocalDate(todayStr);

    let groups = [];
    if (filterYear && !Number.isNaN(Number(filterYear))) {
      const yr = Number(filterYear);
      this.ensureYear(yr);
      groups = this.groupsByYear.get(yr) || [];
    } else {
      const curYear = todayDt ? todayDt.getFullYear() : new Date().getFullYear();
      for (let y = curYear; y <= curYear + 3; y++) {
        this.ensureYear(y);
        groups.push(...(this.groupsByYear.get(y) || []));
      }
    }

    return groups.filter(g=>!g.visibleOnly).map((group) => {
      const startDate = group.days[0].date;
      const endDate = group.days[group.days.length - 1].date;
      const startDt = DateUtils.parseLocalDate(startDate);
      const endDt = DateUtils.parseLocalDate(endDate);
      const daysLeft = this._diffDays(todayDt, startDt);
      const isOngoing = todayDt >= startDt && todayDt <= endDt;
      const isPast = endDt < todayDt;
      const bridge = this.computeBridge(group);
      const isExamClash = this.isExamClash({ ...group, startDate, endDate, bridge });

      return { ...group, startDate, endDate, daysLeft, isOngoing, isPast, bridge, isExamClash };
    });
  },

  getNextUpcomingHoliday() {
    const all = this.getEnrichedHolidays();
    const available = all.filter((h) => !h.isPast);
    const nonClash = available.find((h) => !h.isExamClash);
    return nonClash || available[0] || all[0];
  },

  getUpcomingHolidaysForAI(limit = 3) {
    const all = this.getEnrichedHolidays();
    const available = all
      .filter((h) => !h.isPast && !h.isExamClash)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    return available.slice(0, limit).map((h) => ({
      name: h.name,
      startDate: h.startDate,
      endDate: h.endDate,
      daysLeft: h.daysLeft,
      bridge: h.bridge,
    }));
  },

  _holidayTag(holidayId) {
    return `tatil:${holidayId}`;
  },

  isAddedToCalendar(holidayOrId) {
    const items = DataStore.getAllItems();
    if (typeof holidayOrId === "string") {
      const tag = this._holidayTag(holidayOrId);
      return items.some((item) => item.tags.includes(tag));
    }
    const h = holidayOrId;
    if (!h) return false;
    const legacyTag = this._holidayTag(h.id);
    const expectedTitle = `${h.shortName} Tatili`;
    const bStart = h.bridge?.startDate || h.startDate;
    const bEnd = h.bridge?.endDate || h.endDate;
    return items.some(
      (item) =>
        item.tags.includes(legacyTag) ||
        (item.title === expectedTitle && item.date >= bStart && item.date <= bEnd)
    );
  },

  addOpportunityToCalendar(holiday) {
    const startDt = DateUtils.parseLocalDate(holiday.bridge.startDate);
    const endDt = DateUtils.parseLocalDate(holiday.bridge.endDate);
    const blockDays = [];
    if (startDt && endDt) {
      const span = this._diffDays(startDt, endDt) + 1;
      for (let i = 0; i < span; i++) {
        blockDays.push(DateUtils.toLocalDateStr(DateUtils.addDays(startDt, i)));
      }
    }

    const title = Regions.msg(holiday.shortName + " Tatili",holiday.shortName + " break");
    const existingItems = DataStore.getAllItems();
    const newDays = blockDays.filter(
      (date) => !existingItems.some((item) => item.date === date && (item.title === title || item.tags?.includes(this._holidayTag(holiday.id))))
    );

    if (newDays.length === 0) {
      Toast.show("Bu tatil bloğu zaten takvimde mevcut");
      CalendarView.focusDate(holiday.bridge.startDate);
      Router.navigate("calendar");
      return;
    }

    const baseName = holiday.shortName.toLowerCase().includes("tatil")
      ? holiday.shortName
      : `${holiday.shortName} tatili`;

    newDays.forEach((date, idx) => {
      DataStore.createItem({
        type: "event",
        title,
        content: Regions.en()?holiday.name+" · Day "+(idx+1):`${baseName} ${idx + 1}. gün`,
        date,
        time: "",
        tags: ["tatil",this._holidayTag(holiday.id)],
        priority: 0,
      });
    });

    Toast.show(`${title} (${newDays.length} gün) takvime eklendi`);
    CalendarView.focusDate(holiday.bridge.startDate);
    Router.navigate("calendar");
  },

  _formatCountdown(h) {
    if (h.isOngoing) return "Devam ediyor";
    if (h.isPast) return "Geçti";
    if (h.daysLeft === 0) return "Bugün";
    if (h.daysLeft === 1) return "Yarın";
    return `${h.daysLeft} gün kaldı`;
  },

  _formatRange(startStr, endStr) {
    if (startStr === endStr) return DateUtils.formatShortTurkish(startStr);
    const s = DateUtils.parseLocalDate(startStr);
    const e = DateUtils.parseLocalDate(endStr);
    if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) {
      return `${s.getDate()}–${e.getDate()} ${TR_MONTHS[s.getMonth()]} ${s.getFullYear()}`;
    }
    return `${DateUtils.formatShortTurkish(startStr)} – ${DateUtils.formatShortTurkish(endStr)}`;
  },

  renderYearlySummary() {
    const grid = $("holidaysGrid");
    if (!grid || !grid.parentElement) return;

    let targetYear;
    if (this.activeYearFilter === "upcoming") {
      const nextHoliday = this.getNextUpcomingHoliday();
      targetYear = nextHoliday ? nextHoliday.year : new Date().getFullYear();
    } else {
      targetYear = Number(this.activeYearFilter) || new Date().getFullYear();
    }

    this.ensureYear(targetYear);
    const yearGroups = (this.groupsByYear.get(targetYear) || []).filter(g=>!g.visibleOnly);

    const uniqueLeaveMap = new Map();
    const uniqueVacationSet = new Set();
    let rawTotalDays = 0;
    let rawTotalLeave = 0;

    const evaluated = [];

    yearGroups.forEach((group) => {
      const bridge = this.computeBridge(group);
      const isClash = this.isExamClash({ ...group, bridge });
      if (isClash) return;

      evaluated.push({ group, bridge });

      bridge.leaveDays.forEach((lv) => {
        const dateStr = lv.date;
        const holidayInfo = this.getHolidayForDate(dateStr);
        const dt = DateUtils.parseLocalDate(dateStr);
        const isFreeDay = dt && this._dayLeaveCost(dt) === 0;
        const isFullHoliday = holidayInfo?.planningType === "full";
        if (isFullHoliday || isFreeDay) return;

        rawTotalLeave += lv.amount;
        const prev = uniqueLeaveMap.get(dateStr) || 0;
        uniqueLeaveMap.set(dateStr, Math.max(prev, lv.amount));
      });

      const startDt = DateUtils.parseLocalDate(bridge.startDate);
      const endDt = DateUtils.parseLocalDate(bridge.endDate);
      if (startDt && endDt) {
        const span = this._diffDays(startDt, endDt) + 1;
        rawTotalDays += span;
        for (let i = 0; i < span; i++) {
          uniqueVacationSet.add(DateUtils.toLocalDateStr(DateUtils.addDays(startDt, i)));
        }
      }
    });

    let totalLeave = 0;
    uniqueLeaveMap.forEach((val) => { totalLeave += val; });
    const leaveLabelStr = formatLeaveNumber(totalLeave);
    const totalDays = uniqueVacationSet.size;
    const yearSuffix = formatYearLocative(targetYear);
    const isPastYear = isYearPast(targetYear);

    const hasHolidayOverlap = rawTotalDays > totalDays;
    const hasLeaveOverlap = rawTotalLeave > totalLeave + 0.001;

    let overlapSentence = "";
    if (hasHolidayOverlap && hasLeaveOverlap) {
      overlapSentence = " Çakışan tatil ve izin günleri tek sayıldı.";
    } else if (hasLeaveOverlap) {
      overlapSentence = " Çakışan izinler sayılmadı.";
    } else if (hasHolidayOverlap) {
      overlapSentence = " Çakışan tatil günleri tek sayıldı.";
    }

    const overlapPairs = [];
    for (let i = 0; i < evaluated.length; i++) {
      for (let j = i + 1; j < evaluated.length; j++) {
        const b1 = evaluated[i].bridge;
        const b2 = evaluated[j].bridge;
        if (b1.endDate >= b2.startDate && b2.endDate >= b1.startDate) {
          const n1 = evaluated[i].group.name;
          const n2 = evaluated[j].group.name;
          overlapPairs.push(
            isPastYear
              ? `${n1} ve ${n2} tatilleri kesişiyordu`
              : `${n1} ve ${n2} tatilleri kesişiyor`
          );
        }
      }
    }

    let bubble = $("holidaysSummaryBubble");
    if (!bubble) {
      bubble = document.createElement("div");
      bubble.id = "holidaysSummaryBubble";
      bubble.className = "holidays-summary-bubble";
      grid.insertAdjacentElement("afterend", bubble);
    }

    const verb = isPastYear ? "yapılabiliyordu" : "yapılabilir";
    const safePairs = overlapPairs.map((p) => (typeof escapeHtml === "function" ? escapeHtml(p) : p));
    const pairsHtml = safePairs.length
      ? `<div class="holiday-overlap-note">Not: ${safePairs.join(" · ")}.</div>`
      : "";

    if(Regions.en()){
      bubble.textContent=targetYear+" · "+leaveLabelStr+" leave days for "+totalDays+" days off. Overlaps counted once.";
      return;
    }
    bubble.innerHTML = `
      <span class="summary-bubble-dot" aria-hidden="true"></span>
      <div class="summary-bubble-content">
        <p class="summary-bubble-text">
          <strong>${yearSuffix}</strong> toplam <strong>${leaveLabelStr} gün</strong> izinle
          <strong>${totalDays} gün</strong> tatil ${verb}.${overlapSentence}
        </p>
        ${pairsHtml}
      </div>
    `;
  },

  renderHolidaysView() {
    const cfg = this.getRoleConfig();
    const titleEl = $("holidaysTitle");
    const subEl = $("holidaysSubtitle");
    const grid = $("holidaysGrid");
    if (!grid) return;
    this.releaseDescriptions?.();
    this.releaseDescriptions=null;

    if (titleEl) titleEl.textContent = cfg.holidaysTitle;
    if (subEl) subEl.textContent = cfg.holidaysSubtitle;

    const all = this.getEnrichedHolidays(this.activeYearFilter === "upcoming" ? null : this.activeYearFilter);
    const list = all.filter((h) => {
      if (this.activeYearFilter === "upcoming") {
        return !h.isPast && h.daysLeft >= 0 && h.daysLeft <= 180;
      }
      return String(h.year) === this.activeYearFilter;
    });

    if(!all.length){
      grid.replaceChildren();
      const hint=document.createElement("p");
      hint.className="placeholder-text";
      hint.textContent=Regions.activeFiles().size?Regions.msg("İzin hesabı için bir takvim seç veya desteklenen yıllara dön (2026–2035).","Enable a calendar for leave planning or choose a year in 2026–2035."):
        Regions.msg("İzin fırsatlarını görmek için yukarıdan bir tatil takvimi indir.","Download a holiday calendar above to plan time off.");
      grid.append(hint);
      $("holidaysSummaryBubble")?.remove();
      return;
    }
    if (!list.length) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><h3 class="empty-title">Yaklaşan tatil bulunamadı</h3><p class="empty-description">Farklı bir yıl filtresi seçerek tüm resmi tatilleri inceleyebilirsin.</p></div>`;
      const bubble = $("holidaysSummaryBubble");
      if (bubble) bubble.remove();
      return;
    }

    grid.innerHTML = "";
    list.forEach((h) => {
      const added = this.isAddedToCalendar(h);
      const card = document.createElement("article");
      const isPastHoliday = h.isPast;
      card.className = `holiday-card${isPastHoliday ? " is-past-holiday" : ""}${h.isExamClash ? " is-exam-clash" : ""}${added ? " is-added" : ""}`;

      const top = document.createElement("div");
      top.className = "holiday-card-top";

      const badge = document.createElement("span");
      badge.className = `holiday-bridge-badge${h.bridge.leaveTotal === 0 ? " is-zero" : ""}`;
      badge.textContent = `${formatLeaveNumber(h.bridge.leaveTotal)} gün izinle ${h.bridge.totalDays} gün tatil`;

      const countdown = document.createElement("span");
      countdown.className = `holiday-countdown${h.isOngoing ? " is-now" : ""}`;
      countdown.textContent = this._formatCountdown(h);

      const topRight = document.createElement("div");
      topRight.className = "holiday-card-top-right";
      topRight.appendChild(countdown);
      top.append(badge, topRight);

      const title = document.createElement("h3");
      title.className = "holiday-card-title";
      title.textContent = h.name;

      const dates = document.createElement("p");
      dates.className = "holiday-dates";
      dates.append(Regions.flag(h.source),this._formatRange(h.startDate,h.endDate));

      const leaveInfo = document.createElement("p");
      leaveInfo.className = "holiday-leave-info";
      leaveInfo.id = "holiday-detail-" + grid.childElementCount;


      if (h.isExamClash) {
        leaveInfo.textContent = "Sınav döneminizle çakışması sebebiyle bu tarihte izin / mola önerilmez.";
      } else if (h.bridge.leaveDays.length > 0) {
        const leaveParts = h.bridge.leaveDays.map((lv) => {
          const dt = DateUtils.parseLocalDate(lv.date);
          const dayName = dt ? TR_DOW_NAMES[dt.getDay()] : "";
          const dateStr = DateUtils.formatShortTurkish(lv.date);
          return lv.amount === 0.5 ? `${dateStr} ${dayName} (yarım gün)` : `${dateStr} ${dayName}`;
        });
        const leaveText = leaveParts.length > 1
          ? `${leaveParts.slice(0, -1).join(", ")} ve ${leaveParts[leaveParts.length - 1]}`
          : leaveParts[0];
        const startDt = DateUtils.parseLocalDate(h.bridge.startDate);
        const endDt = DateUtils.parseLocalDate(h.bridge.endDate);
        const startName = startDt ? TR_DOW_NAMES[startDt.getDay()] : "";
        const endName = endDt ? TR_DOW_NAMES[endDt.getDay()] : "";
        const leaveAmt = formatLeaveNumber(h.bridge.leaveTotal);
        const actionVerb = isPastHoliday ? "tatil yapılabiliyordu" : "tatil yapabilirsin";
        leaveInfo.textContent = `${leaveText} (${leaveAmt} gün izin) ile ${DateUtils.formatShortTurkish(h.bridge.startDate)} ${startName} – ${DateUtils.formatShortTurkish(h.bridge.endDate)} ${endName} arası kesintisiz ${h.bridge.totalDays} gün ${actionVerb}.`;
      } else {
        const startDt = DateUtils.parseLocalDate(h.bridge.startDate);
        const endDt = DateUtils.parseLocalDate(h.bridge.endDate);
        const startName = startDt ? TR_DOW_NAMES[startDt.getDay()] : "";
        const endName = endDt ? TR_DOW_NAMES[endDt.getDay()] : "";
        leaveInfo.textContent = `İzin almadan ${DateUtils.formatShortTurkish(h.bridge.startDate)} ${startName} – ${DateUtils.formatShortTurkish(h.bridge.endDate)} ${endName} arası ${h.bridge.totalDays} gün tatil.`;
      }

      if (Regions.en() && !h.isExamClash) {
        const leave=h.bridge.leaveDays.map(d=>DateUtils.formatShortTurkish(d.date)+(d.amount===0.5?" (half day)":"")).join(", ");
        leaveInfo.textContent=this._formatRange(h.bridge.startDate,h.bridge.endDate)+" · "+(leave?"Take leave on "+leave:"No leave needed");
      }
      card.append(top, title, dates, leaveInfo);

      if (h.isExamClash) {
        const warn = document.createElement("div");
        warn.className = "holiday-exam-warning";
        warn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg><span>Sınav dönemiyle çakışıyor — mola önerilmez</span>`;
        card.appendChild(warn);
      } else if (h.note) {
        const noteEl = document.createElement("span");
        noteEl.className = "holiday-note";
        noteEl.textContent = h.note;
        card.appendChild(noteEl);
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `holiday-action-btn${added ? " is-added" : ""}`;
      if (added) {
        btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg><span>${cfg.addedBtn} · Takvimde Gör</span>`;
      } else {
        btn.textContent = h.isExamClash
          ? "Sınav Çakışması"
          : h.bridge.leaveTotal > 0
            ? cfg.addBtn
            : cfg.addZeroBtn;
      }

      if (h.isExamClash && !added) {
        btn.classList.add("is-disabled-clash");
        btn.disabled = true;
      } else {
        btn.addEventListener("click", () => this.addOpportunityToCalendar(h));
      }

      card.appendChild(btn);
      grid.appendChild(card);
    });
    this.releaseDescriptions=bindHolidayDescriptions(grid);
    this.renderYearlySummary();
  },

  renderHomeCard() {
    const titleEl = $("upcomingHolidayCardTitle");
    const badgeEl = $("upcomingHolidayBadge");
    const bodyEl = $("upcomingHolidayBody");
    if (!bodyEl) return;

    const cfg = this.getRoleConfig();
    if (titleEl) titleEl.textContent = cfg.homeCardTitle;

    const next = this.getNextUpcomingHoliday();
    if (!next) {
      if (badgeEl) badgeEl.textContent = "—";
      bodyEl.replaceChildren();
      const manage=document.createElement("button");
      manage.type="button";manage.className="btn-soft";
      manage.textContent=Regions.msg("Tatil takvimlerini yönet","Manage holiday calendars");
      manage.onclick=()=>$("regionManage").click();
      bodyEl.append(manage);
      return;
    }

    if (badgeEl) badgeEl.textContent = this._formatCountdown(next);

    const added = this.isAddedToCalendar(next);
    const parentCard = bodyEl.closest(".summary-card");
    if (parentCard) parentCard.classList.toggle("is-holiday-added", added);

    const safeName = typeof escapeHtml === "function" ? escapeHtml(next.name) : next.name;
    const checkSvg = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

    bodyEl.innerHTML = `
      <div class="upcoming-holiday-box${added ? " is-added" : ""}">
        <div class="upcoming-holiday-main">
          <div class="upcoming-holiday-title-row">
            <strong class="upcoming-holiday-name">${safeName}</strong>
          </div>
          <span class="upcoming-holiday-date">${this._formatRange(next.startDate, next.endDate)}</span>
        </div>
        <div class="upcoming-holiday-pill">${formatLeaveNumber(next.bridge.leaveTotal)} gün izinle ${next.bridge.totalDays} gün tatil</div>
        <div class="upcoming-holiday-actions">
          <button type="button" class="btn-soft upcoming-holiday-btn${added ? " is-added" : ""}" id="homeHolidayQuickAddBtn">
            ${added ? `${checkSvg}<span>${cfg.addedBtn} · Gör</span>` : (next.bridge.leaveTotal > 0 ? cfg.addBtn : cfg.addZeroBtn)}
          </button>
          <button type="button" class="btn-link" id="homeHolidaySeeAllBtn">Tümünü Gör →</button>
        </div>
      </div>
    `;

    $("homeHolidayQuickAddBtn")?.addEventListener("click", () => this.addOpportunityToCalendar(next));
    $("homeHolidaySeeAllBtn")?.addEventListener("click", () => Router.navigate("holidays"));
  },

  renderHomeChips() {
    const wrap = $("homeSuggestionChips");
    if (!wrap) return;

    const cfg = this.getRoleConfig();
    const next = this.getNextUpcomingHoliday();
    const firstChip = next
      ? {
          label: next.suggestion,
          text: `${DateUtils.formatShortTurkish(next.startDate)} ${next.suggestion}`,
          tone: "chip-accent",
        }
      : { label: "Yılbaşı kutlaması planla", text: "Yılbaşı kutlaması planla", tone: "chip-accent" };

    const chipsData = [...(next?[firstChip]:[]), ...cfg.chips];
    wrap.innerHTML = "";

    chipsData.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `chip ${item.tone}`;
      btn.textContent = item.label;
      btn.addEventListener("click", () => {
        const input = $("quickPlanInput");
        if (!input) return;
        input.value = Regions.en()?Regions.text(item.label):item.text;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.focus();
      });
      wrap.appendChild(btn);
    });
  },

  reorderYearFilters() {
    const group = $("holidaysFilterGroup");
    if (!group) return;

    const currentYear = new Date().getFullYear();
    const targetYears = [currentYear, currentYear + 1, currentYear + 2, currentYear + 3];

    targetYears.forEach((yr) => {
      const yrStr = String(yr);
      if (!group.querySelector(`.filter-pill[data-year-filter="${yrStr}"]`)) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "filter-pill";
        btn.dataset.yearFilter = yrStr;
        btn.textContent = yrStr;
        group.appendChild(btn);
      }
    });

    const allBtns = Array.from(group.querySelectorAll(".filter-pill[data-year-filter]"));
    const upcomingBtn = allBtns.find((b) => b.dataset.yearFilter === "upcoming");
    const yearBtns = allBtns.filter((b) => b.dataset.yearFilter !== "upcoming");

    const futureActive = [];
    const past = [];
    yearBtns.forEach((btn) => {
      const yr = Number(btn.dataset.yearFilter);
      if (Number.isNaN(yr)) return;
      if (isYearPast(yr)) past.push(btn);
      else futureActive.push(btn);
    });

    past.sort((a, b) => Number(a.dataset.yearFilter) - Number(b.dataset.yearFilter));
    futureActive.sort((a, b) => Number(a.dataset.yearFilter) - Number(b.dataset.yearFilter));

    const newOrder = [...past, upcomingBtn, ...futureActive].filter(Boolean);
    newOrder.forEach((btn) => {
      const isPast = past.includes(btn);
      btn.classList.toggle("is-past-year", isPast);
      group.appendChild(btn);
    });

    const activeFilter = this.activeYearFilter;
    allBtns.forEach((b) => b.classList.toggle("is-active", b.dataset.yearFilter === activeFilter));
  },

  bindFilters() {
    const group = $("holidaysFilterGroup");
    if (!group || group.dataset.bound === "1") return;
    group.dataset.bound = "1";

    group.addEventListener("click", (e) => {
      const btn = e.target.closest(".filter-pill[data-year-filter]");
      if (!btn) return;
      this.activeYearFilter = btn.dataset.yearFilter;
      group.querySelectorAll(".filter-pill[data-year-filter]").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
      });
      this.renderHolidaysView();
    });
  },

  renderAll() {
    if (Router.currentView === "holidays") {
      this.reorderYearFilters();
      this.renderHolidaysView();
    } else if (Router.currentView === "home") {
      this.renderHomeCard();
      this.renderHomeChips();
    }
  },

  init() {
    this._buildDayMap();
    this.bindFilters();
    ViewScheduler.dirty.holidays = Router.currentView !== "holidays";
    this.renderAll();
  },
};

document.addEventListener("DOMContentLoaded", () => {
  try {
    HolidayEngine.init();
  } catch (e) {
    console.error("[INIT ERROR] HolidayEngine:", e);
  }
});