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

/* 2026–2035 Türkiye Diyanet Resmi Dini Bayram Tablosu */
const ISLAMIC_HOLIDAY_TABLE = {
  2026: {
    ramazanArefe: "2026-03-19",
    ramazanDays: ["2026-03-20", "2026-03-21", "2026-03-22"],
    kurbanArefe: "2026-05-26",
    kurbanDays: ["2026-05-27", "2026-05-28", "2026-05-29", "2026-05-30"],
  },
  2027: {
    ramazanArefe: "2027-03-08",
    ramazanDays: ["2027-03-09", "2027-03-10", "2027-03-11"],
    kurbanArefe: "2027-05-15",
    kurbanDays: ["2027-05-16", "2027-05-17", "2027-05-18", "2027-05-19"],
  },
  2028: {
    ramazanArefe: "2028-02-26",
    ramazanDays: ["2028-02-27", "2028-02-28", "2028-02-29"],
    kurbanArefe: "2028-05-04",
    kurbanDays: ["2028-05-05", "2028-05-06", "2028-05-07", "2028-05-08"],
  },
  2029: {
    ramazanArefe: "2029-02-14",
    ramazanDays: ["2029-02-15", "2029-02-16", "2029-02-17"],
    kurbanArefe: "2029-04-23",
    kurbanDays: ["2029-04-24", "2029-04-25", "2029-04-26", "2029-04-27"],
  },
  2030: {
    ramazanArefe: "2030-02-04",
    ramazanDays: ["2030-02-05", "2030-02-06", "2030-02-07"],
    kurbanArefe: "2030-04-13",
    kurbanDays: ["2030-04-14", "2030-04-15", "2030-04-16", "2030-04-17"],
  },
  2031: {
    ramazanArefe: "2031-01-24",
    ramazanDays: ["2031-01-25", "2031-01-26", "2031-01-27"],
    kurbanArefe: "2031-04-02",
    kurbanDays: ["2031-04-03", "2031-04-04", "2031-04-05", "2031-04-06"],
  },
  2032: {
    ramazanArefe: "2032-01-13",
    ramazanDays: ["2032-01-14", "2032-01-15", "2032-01-16"],
    kurbanArefe: "2032-03-21",
    kurbanDays: ["2032-03-22", "2032-03-23", "2032-03-24", "2032-03-25"],
  },
  2033: {
    ramazanArefe: "2033-01-02",
    ramazanDays: ["2033-01-03", "2033-01-04", "2033-01-05"],
    kurbanArefe: "2033-03-11",
    kurbanDays: ["2033-03-12", "2033-03-13", "2033-03-14", "2033-03-15"],
  },
  2034: {
    ramazanArefe: "2033-12-22",
    ramazanDays: ["2033-12-23", "2033-12-24", "2033-12-25"],
    kurbanArefe: "2034-02-28",
    kurbanDays: ["2034-03-01", "2034-03-02", "2034-03-03", "2034-03-04"],
  },
  2035: {
    ramazanArefe: "2034-12-12",
    ramazanDays: ["2034-12-13", "2034-12-14", "2034-12-15"],
    kurbanArefe: "2035-02-18",
    kurbanDays: ["2035-02-19", "2035-02-20", "2035-02-21", "2035-02-22"],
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

function getReligiousHolidaysForYear(year) {
  if (ISLAMIC_HOLIDAY_TABLE[year]) {
    return ISLAMIC_HOLIDAY_TABLE[year];
  }
  try {
    const fmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { month: "numeric", day: "numeric" });
    const pad = (n) => String(n).padStart(2, "0");
    const toYMD = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

    let ramazanStart = null;
    let kurbanStart = null;

    let cur = new Date(year, 0, 1);
    while (cur.getFullYear() === year) {
      const parts = fmt.formatToParts(cur);
      const m = parseInt(parts.find((p) => p.type === "month")?.value || "0", 10);
      const d = parseInt(parts.find((p) => p.type === "day")?.value || "0", 10);
      if (m === 10 && d === 1 && !ramazanStart) ramazanStart = new Date(cur);
      if (m === 12 && d === 10 && !kurbanStart) kurbanStart = new Date(cur);
      cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
    }

    if (ramazanStart && kurbanStart) {
      return {
        ramazanArefe: toYMD(DateUtils.addDays(ramazanStart, -1)),
        ramazanDays: [0, 1, 2].map((i) => toYMD(DateUtils.addDays(ramazanStart, i))),
        kurbanArefe: toYMD(DateUtils.addDays(kurbanStart, -1)),
        kurbanDays: [0, 1, 2, 3].map((i) => toYMD(DateUtils.addDays(kurbanStart, i))),
      };
    }
  } catch (_) {}

  const shift = (year - 2035) * 11;
  const baseRam = new Date(2035, 11, 2);
  const baseKur = new Date(2035, 1, 19);
  const rStart = DateUtils.addDays(baseRam, -shift);
  const kStart = DateUtils.addDays(baseKur, -shift);
  return {
    ramazanArefe: DateUtils.toLocalDateStr(DateUtils.addDays(rStart, -1)),
    ramazanDays: [0, 1, 2].map((i) => DateUtils.toLocalDateStr(DateUtils.addDays(rStart, i))),
    kurbanArefe: DateUtils.toLocalDateStr(DateUtils.addDays(kStart, -1)),
    kurbanDays: [0, 1, 2, 3].map((i) => DateUtils.toLocalDateStr(DateUtils.addDays(kStart, i))),
  };
}

function generateHolidayGroupsForYear(year) {
  const rel = getReligiousHolidaysForYear(year);

  const groups = [
    {
      id: `${year}-yilbasi`,
      year,
      name: "Yılbaşı",
      shortName: "Yılbaşı",
      suggestion: "Yılbaşı kutlaması planla",
      days: [{ date: `${year}-01-01`, type: "full" }],
    },
    {
      id: `${year}-ramazan`,
      year,
      name: "Ramazan Bayramı",
      shortName: "Ramazan Bayramı",
      suggestion: "Ramazan Bayramı ziyaret ve tatil planı yap",
      days: [
        { date: rel.ramazanArefe, type: "half", label: "Ramazan Arefesi (Yarım Gün)" },
        ...rel.ramazanDays.map((dt) => ({ date: dt, type: "full" })),
      ],
    },
    {
      id: `${year}-23nisan`,
      year,
      name: "Ulusal Egemenlik ve Çocuk Bayramı",
      shortName: "23 Nisan",
      suggestion: "23 Nisan tatili için gezi planla",
      days: [{ date: `${year}-04-23`, type: "full" }],
    },
    {
      id: `${year}-1mayis`,
      year,
      name: "Emek ve Dayanışma Günü",
      shortName: "1 Mayıs",
      suggestion: "1 Mayıs dinlenme planla",
      days: [{ date: `${year}-05-01`, type: "full" }],
    },
    {
      id: `${year}-19mayis`,
      year,
      name: "Atatürk'ü Anma, Gençlik ve Spor Bayramı",
      shortName: "19 Mayıs",
      suggestion: "19 Mayıs gençlik ve bahar tatili planla",
      days: [{ date: `${year}-05-19`, type: "full" }],
    },
    {
      id: `${year}-kurban`,
      year,
      name: "Kurban Bayramı",
      shortName: "Kurban Bayramı",
      suggestion: "Kurban Bayramı seyahat ve tatil planla",
      days: [
        { date: rel.kurbanArefe, type: "half", label: "Kurban Arefesi (Yarım Gün)" },
        ...rel.kurbanDays.map((dt) => ({ date: dt, type: "full" })),
      ],
    },
    {
      id: `${year}-15temmuz`,
      year,
      name: "Demokrasi ve Millî Birlik Günü",
      shortName: "15 Temmuz",
      suggestion: "15 Temmuz yaz molası planla",
      days: [{ date: `${year}-07-15`, type: "full" }],
    },
    {
      id: `${year}-30agustos`,
      year,
      name: "Zafer Bayramı",
      shortName: "30 Ağustos",
      suggestion: "30 Ağustos hafta sonu etkinliği planla",
      days: [{ date: `${year}-08-30`, type: "full" }],
    },
    {
      id: `${year}-29ekim`,
      year,
      name: "Cumhuriyet Bayramı",
      shortName: "29 Ekim",
      suggestion: "Cumhuriyet Bayramı sonbahar kaçamağı planla",
      days: [
        { date: `${year}-10-28`, type: "half", label: "29 Ekim Arefesi (Yarım Gün)" },
        { date: `${year}-10-29`, type: "full" },
      ],
    },
  ];

  if (rel.kurbanDays.includes(`${year}-05-19`)) {
    const kur = groups.find((g) => g.id === `${year}-kurban`);
    const may = groups.find((g) => g.id === `${year}-19mayis`);
    if (kur) kur.note = "4. günü 19 Mayıs ile birleşir";
    if (may) may.note = "Kurban Bayramı'nın 4. günüyle çakışır";
  }

  groups.sort((a, b) => a.days[0].date.localeCompare(b.days[0].date));
  return groups;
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
            name: d.label || group.name,
            shortName: d.type === "half" ? `${group.shortName} (½)` : group.shortName,
            groupIds: [group.id],
          });
        } else {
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
    if (holidayInfo) {
      if (holidayInfo.type === "half") {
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

    return groups.map((group) => {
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

    const title = `${holiday.shortName} Tatili`;
    const existingItems = DataStore.getAllItems();
    const newDays = blockDays.filter(
      (date) => !existingItems.some((item) => item.date === date && item.title === title)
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
        content: `${baseName} ${idx + 1}. gün`,
        date,
        time: "",
        tags: ["tatil"],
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
    const yearGroups = this.groupsByYear.get(targetYear) || [];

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
        const isFullHoliday = holidayInfo && holidayInfo.type === "full";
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

    if (titleEl) titleEl.textContent = cfg.holidaysTitle;
    if (subEl) subEl.textContent = cfg.holidaysSubtitle;

    const all = this.getEnrichedHolidays(this.activeYearFilter === "upcoming" ? null : this.activeYearFilter);
    const list = all.filter((h) => {
      if (this.activeYearFilter === "upcoming") {
        return !h.isPast && h.daysLeft >= 0 && h.daysLeft <= 180;
      }
      return String(h.year) === this.activeYearFilter;
    });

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
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "holiday-toggle";
      toggle.textContent = h.name;
      toggle.setAttribute("aria-expanded","false");
      toggle.addEventListener("click", () => {
        toggle.setAttribute("aria-expanded", String(card.classList.toggle("is-expanded")));
      });
      title.appendChild(toggle);

      const dates = document.createElement("p");
      dates.className = "holiday-dates";
      dates.textContent = `Resmî tatil · ${this._formatRange(h.startDate, h.endDate)}`;

      const leaveInfo = document.createElement("p");
      leaveInfo.className = "holiday-leave-info";
      leaveInfo.id = "holiday-detail-" + grid.childElementCount;
      toggle.setAttribute("aria-controls",leaveInfo.id);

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
      bodyEl.innerHTML = `<p class="placeholder-text">Yaklaşan resmi tatil kaydı bulunamadı.</p>`;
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

    const chipsData = [firstChip, ...cfg.chips];
    wrap.innerHTML = "";

    chipsData.forEach((item) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `chip ${item.tone}`;
      btn.textContent = item.label;
      btn.addEventListener("click", () => {
        const input = $("quickPlanInput");
        if (!input) return;
        input.value = item.text;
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