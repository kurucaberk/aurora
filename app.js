const STORAGE_KEY = "appState";
const ROLE_LABELS = { student: "Öğrenci", employee: "Çalışan", freelancer: "Serbest" };
const TR_MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const PRIORITY_OPTIONS_HTML = `
  <option value="0" selected>Önem Yok</option>
  <option value="1">Düşük</option>
  <option value="2">Orta</option>
  <option value="3">Kritik</option>
`;
const DEFAULT_STATE = {
  userSettings: { name: "", role: "student", theme: "light" },
  items: [],
  habitProfile: {},
  dailyAiCache: null,
};

const ICON_EDIT = `<svg class="ui-svg-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>`;
const ICON_DELETE = `<svg class="ui-svg-icon" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>`;
const ICON_CHECK = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>`;
const ICON_CLOSE = `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
const ICON_REFRESH = `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"></path><polyline points="21 3 21 9 15 9"></polyline></svg>`;

const AURORA_ICONS = {
  sparkle: `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z"></path><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"></path></svg>`,
  sparkleLg: `<svg class="ui-svg-icon" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8L12 3z"></path><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"></path></svg>`,
  bolt: `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"></polygon></svg>`,
  briefcase: `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="7" width="20" height="14" rx="2"></rect><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"></path></svg>`,
  sliders: `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="6" x2="20" y2="6"></line><circle cx="9" cy="6" r="2" fill="var(--bg)"></circle><line x1="4" y1="12" x2="20" y2="12"></line><circle cx="15" cy="12" r="2" fill="var(--bg)"></circle><line x1="4" y1="18" x2="20" y2="18"></line><circle cx="11" cy="18" r="2" fill="var(--bg)"></circle></svg>`,
  image: `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"></rect><circle cx="8.5" cy="9.5" r="1.5"></circle><polyline points="21 15 16 10 5 20"></polyline></svg>`,
  importIcon: `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`,
  alert: `<svg class="ui-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
  undo: `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 14 4 9 9 4"></polyline><path d="M20 20v-7a4 4 0 0 0-4-4H4"></path></svg>`,
  plus: `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`,
  external: `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"></line><polyline points="7 7 17 7 17 17"></polyline></svg>`,
  trash: `<svg class="ui-svg-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path></svg>`,
  chevLeft: `<svg class="ui-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>`,
  chevRight: `<svg class="ui-svg-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>`,
  sun: `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><line x1="12" y1="2" x2="12" y2="4"></line><line x1="12" y1="20" x2="12" y2="22"></line><line x1="4.93" y1="4.93" x2="6.34" y2="6.34"></line><line x1="17.66" y1="17.66" x2="19.07" y2="19.07"></line><line x1="2" y1="12" x2="4" y2="12"></line><line x1="20" y1="12" x2="22" y2="12"></line></svg>`,
  scale: `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>`,
  copy: `<svg class="ui-svg-icon" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>`,
};
window.AuroraIcons = AURORA_ICONS;

const $ = (id) => document.getElementById(id);
const IS_DESKTOP_APP = () => document.documentElement.classList.contains("desktop-app");

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const DateUtils = {
  pad: (n) => String(n).padStart(2, "0"),

  toLocalDateStr(d = new Date()) {
    return `${d.getFullYear()}-${this.pad(d.getMonth() + 1)}-${this.pad(d.getDate())}`;
  },

  parseLocalDate(str) {
    if (!str || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
    const [y, m, d] = str.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? dt : null;
  },

  addDays(d, amount) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + amount);
  },

  addMonths(d, amount) {
    const targetMonthIndex = d.getMonth() + amount;
    const candidate = new Date(d.getFullYear(), targetMonthIndex, d.getDate());
    const expectedMonth = ((targetMonthIndex % 12) + 12) % 12;
    if (candidate.getMonth() !== expectedMonth) {
      return new Date(candidate.getFullYear(), candidate.getMonth(), 0);
    }
    return candidate;
  },

  formatLongTurkish(dateOrStr) {
    const dt = typeof dateOrStr === "string" ? this.parseLocalDate(dateOrStr) : dateOrStr;
    if (!dt) return "";
    const datePart = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" }).format(dt);
    const dayPart = new Intl.DateTimeFormat("tr-TR", { weekday: "long" }).format(dt);
    return `${datePart}, ${dayPart.charAt(0).toLocaleUpperCase("tr-TR")}${dayPart.slice(1)}`;
  },

  formatShortTurkish(str) {
    const dt = this.parseLocalDate(str);
    return dt ? `${dt.getDate()} ${TR_MONTHS[dt.getMonth()]} ${dt.getFullYear()}` : "";
  },

  formatFriendlyTurkish(str) {
    const dt = this.parseLocalDate(str);
    if (!dt) return "";
    const sameYear = dt.getFullYear() === new Date().getFullYear();
    return sameYear
      ? `${dt.getDate()} ${TR_MONTHS[dt.getMonth()]}`
      : `${dt.getDate()} ${TR_MONTHS[dt.getMonth()]} ${dt.getFullYear()}`;
  },

  getTimeState(item, now = new Date()) {
    if (!item) return { state: "normal", minsLeft: null };
    if (item.completed) return { state: "completed", minsLeft: null };
    const todayStr = this.toLocalDateStr(now);
    if (!item.date) return { state: "normal", minsLeft: null };
    if (item.date < todayStr) return { state: "passed", minsLeft: -9999 };
    if (item.date > todayStr) return { state: "future", minsLeft: null };
    if (!item.time || !/^\d{2}:\d{2}$/.test(item.time)) {
      return { state: "allday", minsLeft: null };
    }
    const [hh, mm] = item.time.split(":").map(Number);
    const itemMins = hh * 60 + mm;
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const diff = itemMins - nowMins;
    if (diff < 0) return { state: "passed", minsLeft: diff };
    if (diff <= 60) return { state: "urgent", minsLeft: diff };
    if (diff <= 180) return { state: "soon", minsLeft: diff };
    return { state: "upcoming", minsLeft: diff };
  },

  isTimePassed(item, now = new Date()) {
    if (!item || !item.date) return false;
    const todayStr = this.toLocalDateStr(now);
    if (item.date < todayStr) return true;
    if (item.date > todayStr) return false;
    if (!item.time || !/^\d{2}:\d{2}$/.test(item.time)) return false;
    const [hh, mm] = item.time.split(":").map(Number);
    return (hh * 60 + mm) < (now.getHours() * 60 + now.getMinutes());
  },

  getTimeStateClass(item, now = new Date()) {
    const info = this.getTimeState(item, now);
    if (info.state === "urgent") return "is-time-urgent";
    if (info.state === "soon") return "is-time-soon";
    if (info.state === "passed") return "is-time-passed";
    return "";
  },

  sortByTime(items, now = new Date()) {
    const todayStr = this.toLocalDateStr(now);
    const getBucket = (it) => {
      if (it.completed) return 3;
      const isPastDate = Boolean(it.date && it.date < todayStr);
      if (!isPastDate && it.date === todayStr && it.time) {
        const st = this.getTimeState(it, now).state;
        if (st === "passed") return 2;
        return 0;
      }
      if (it.time) return 0;
      return 1;
    };
    return [...items].sort((a, b) => {
      const ba = getBucket(a);
      const bb = getBucket(b);
      if (ba !== bb) return ba - bb;
      if (a.time && b.time) return a.time.localeCompare(b.time);
      if (a.time) return -1;
      if (b.time) return 1;
      const pa = Number(a.priority) || 0;
      const pb = Number(b.priority) || 0;
      if (pa !== pb) return pb - pa;
      return (b.updatedAt || "").localeCompare(a.updatedAt || "");
    });
  },
};

const TextUtils = {
  keywordRules: [
    [/\bmakal\w*/i, "Makale"],
    [/\bslayt\w*/i, "Slayt"],
    [/\bsunum\w*/i, "Sunum"],
    [/\brapor\w*/i, "Rapor"],
    [/\bproje\w*/i, "Proje"],
    [/\bodev\w*/i, "Ödev"],
    [/\bsinav\w*/i, "Sınav"],
    [/\bvize\w*/i, "Vize"],
    [/\bfinal\w*/i, "Final"],
    [/\bquiz\w*/i, "Quiz"],
    [/\botel\w*/i, "Otel"],
    [/\bucus\w*|\bucak\w*/i, "Uçuş"],
    [/\bbilet\w*/i, "Bilet"],
    [/\btren\w*/i, "Tren"],
    [/\botobus\w*/i, "Otobüs"],
    [/\btoplanti\w*/i, "Toplantı"],
    [/\brandevu\w*/i, "Randevu"],
    [/\bdisci\w*|\bdis\s+hek/i, "Dişçi"],
    [/\bdoktor\w*|\bhastane\w*|\bmuayene\w*/i, "Doktor"],
    [/\bderbi\w*/i, "Derbi"],
    [/\bmac\w*/i, "Maç"],
    [/\bspor\w*|\bantrenman\w*|\bgym\b|\bkosu\w*/i, "Spor"],
    [/\bfatura\w*/i, "Fatura"],
    [/\bodeme\w*|\bkira\w*/i, "Ödeme"],
    [/\balisveris\w*|\bmarket\w*/i, "Market"],
    [/\bkargo\w*/i, "Kargo"],
    [/\beczane\w*|\bilac\w*/i, "Eczane"],
    [/\bbanka\w*/i, "Banka"],
    [/\bmulakat\w*/i, "Mülakat"],
    [/\bstaj\w*/i, "Staj"],
    [/\bbasvuru\w*/i, "Başvuru"],
    [/\bteslim\w*/i, "Teslim"],
    [/\bkutuphane\w*/i, "Kütüphane"],
    [/\bkitap\w*/i, "Kitap"],
    [/\bsinema\w*|\bfilm\w*/i, "Sinema"],
    [/\bdizi\w*/i, "Dizi"],
    [/\bkonser\w*/i, "Konser"],
    [/\bdogum\s+gun/i, "Doğum G."],
    [/\brezervasyon\w*/i, "Rezervasyon"],
    [/\bvardiya\w*|\bnobet\w*/i, "Vardiya"],
    [/\bservis\w*|\bbakim\w*|\baraba\w*|\barac\w*/i, "Araç"],
    [/\bkuafor\w*|\bberber\w*/i, "Berber"],
    [/\bpasaport\w*/i, "Pasaport"],
    [/\bkahve\w*|\bbulusma\w*/i, "Buluşma"],
    [/\byemek\w*|\bkahvalti\w*/i, "Yemek"],
    [/\byazilim\w*|\bkod\w*/i, "Yazılım"],
    [/\btatil\w*/i, "Tatil"],
    [/\bmola\w*/i, "Mola"],
    [/\bizin\w*/i, "İzin"],
    [/\bders\w*/i, "Ders"],
    [/\bkurs\w*|\begitim\w*|\bseminer\w*/i, "Eğitim"],
    [/\bingilizce\w*|\balmanca\w*|\bdil\b/i, "Dil"],
    [/\bmacfit\b|\bpilates\w*|\byuzme\w*|\bfitness\w*/i, "Spor"],
    [/\bkredi\w*|\btaksit\w*|\bbutce\w*/i, "Finans"],
    [/\bborsa\w*|\byatirim\w*|\bhisse\w*/i, "Yatırım"],
    [/\bveteriner\w*|\bkedi\w*|\bkopek\w*/i, "Evcil"],
    [/\btamir\w*|\byikama\w*|\bdetay\w*/i, "Bakım"],
    [/\bkonsolosluk\w*|\bvize\s+randevu/i, "Vize"],
    [/\bgithub\w*|\bpython\w*|\bveritabani\w*/i, "Yazılım"],
  ],

  ignoreWords: new Set([
    "ve", "ile", "icin", "bir", "bu", "su", "o", "da", "de", "ta", "te", "ki", "mi", "mu",
    "hoca", "hocaya", "hocayla", "hocadan", "bey", "beye", "hanim", "hanima",
    "bugun", "yarin", "oglen", "ogle", "sabah", "aksam", "gece", "haftaya", "gelecek", "saat",
    "ilet", "iletecegim", "gonder", "gonderecegim", "yap", "yapacagim", "et", "edecegim",
    "git", "gidecegim", "al", "alacagim", "bak", "bakacagim", "yaz", "yazacagim",
    "hazirla", "kontrol", "bitir", "tamamla", "unutma", "ara", "sor", "ver", "gel", "kal",
    "stix", "stixten", "stixe", "mail", "mailden", "whatsapp", "wp", "online", "uzerinden",
  ]),

  extractShortLabel(item) {
    if (!item) return "";
    if (typeof item.shortLabel === "string" && item.shortLabel.trim()) {
      return item.shortLabel.trim().slice(0, 14);
    }

    const rawTitle = String(item.title || "").trim();
    if (!rawTitle) return "Plan";

    const rawWords = rawTitle.split(/\s+/).filter(Boolean);
    if (rawWords.length === 1 && rawWords[0].length <= 12) {
      return rawWords[0].charAt(0).toLocaleUpperCase("tr-TR") + rawWords[0].slice(1);
    }

    const norm = DateTimeParser.normalize(rawTitle);

    for (const [rx, label] of this.keywordRules) {
      if (rx.test(norm)) return label;
    }

    const cleaned = (DateTimeParser.extract(rawTitle).cleanText || rawTitle).trim();
    const tokens = cleaned
      .replace(/[^\p{L}\p{N}\s'-]/gu, " ")
      .split(/\s+/)
      .filter(Boolean);

    const candidates = [];
    for (let i = 0; i < tokens.length; i++) {
      const orig = tokens[i];
      const low = DateTimeParser.normalize(orig);
      if (low.length < 2 || /^\d+$/.test(low) || this.ignoreWords.has(low)) continue;
      const nextLow = tokens[i + 1] ? DateTimeParser.normalize(tokens[i + 1]) : "";
      if (nextLow.startsWith("hoca") || nextLow === "bey" || nextLow === "beye" || nextLow === "hanim" || nextLow === "hanima") {
        continue;
      }
      candidates.push(orig);
    }

    const picked = candidates.length ? candidates[candidates.length - 1] : (tokens[0] || rawWords[0]);
    const formatted = picked.charAt(0).toLocaleUpperCase("tr-TR") + picked.slice(1);
    return formatted.length > 13 ? `${formatted.slice(0, 12)}…` : formatted;
  },
};

const DateTimeParser = {
  months: {
    ocak: 1, subat: 2, mart: 3, nisan: 4, mayis: 5, haziran: 6,
    temmuz: 7, agustos: 8, eylul: 9, ekim: 10, kasim: 11, aralik: 12,
  },

  weekdays: {
    pazar: 0, paz: 0, pzr: 0,
    pazartesi: 1, pzt: 1, ptesi: 1,
    sali: 2, sal: 2, sli: 2,
    carsamba: 3, car: 3, crs: 3,
    persembe: 4, per: 4, prs: 4,
    cuma: 5, cum: 5, cma: 5,
    cumartesi: 6, cmt: 6, cts: 6, ctesi: 6,
  },

  dayTimeEntries: [
    ["ogleden sonra", "15:00"],
    ["aksam uzeri", "17:00"],
    ["aksamustu", "17:00"],
    ["sabahleyin", "09:00"],
    ["ogleleyin", "13:00"],
    ["aksamleyin", "19:00"],
    ["ogleyin", "13:00"],
    ["sabah", "09:00"],
    ["oglen", "13:00"],
    ["ogle", "13:00"],
    ["ikindi", "17:00"],
    ["aksam", "19:00"],
    ["gece", "22:00"],
  ],

  normalize(s) {
    return String(s || "")
      .toLocaleLowerCase("tr-TR")
      .replace(/ı/g, "i")
      .replace(/ğ/g, "g")
      .replace(/ü/g, "u")
      .replace(/ş/g, "s")
      .replace(/ö/g, "o")
      .replace(/ç/g, "c");
  },

  _normalizeWithMap(src) {
    let norm = "";
    const map = [];
    for (let i = 0; i < src.length; i++) {
      const folded = this.normalize(src[i]);
      for (let j = 0; j < folded.length; j++) {
        norm += folded[j];
        map.push(i);
      }
    }
    map.push(src.length);
    return { norm, map };
  },

  isValid(y, m, d) {
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    const dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  },

  _matchBounded(norm, innerPattern) {
    const rx = new RegExp(`(^|[\\s,.;:!?()\\-])(${innerPattern})(?=$|[\\s,.;:!?()\\-])`, "i");
    const m = rx.exec(norm);
    if (!m) return null;
    const start = m.index + m[1].length;
    const end = start + m[2].length;
    return { match: m, start, end, text: m[2] };
  },

  _findWeekdayMatch(norm) {
    const keys = Object.keys(this.weekdays).sort((a, b) => b.length - a.length);
    const res = this._matchBounded(norm, `(?:${keys.join("|")})(?:\\s+gunu)?(?:'?(?:d[ae]|t[ae]))?`);
    if (!res) return null;
    const baseKey = res.text.toLowerCase().split(/[\s']/)[0].replace(/(?:d[ae]|t[ae])$/, "");
    const directKey = res.text.toLowerCase().split(/[\s']/)[0];
    const key = Object.prototype.hasOwnProperty.call(this.weekdays, directKey) ? directKey : baseKey;
    if (!Object.prototype.hasOwnProperty.call(this.weekdays, key)) return null;
    return { day: this.weekdays[key], start: res.start, end: res.end };
  },

  _stripSpans(src, map, spans) {
    if (!src || !spans.length) return src.trim();
    const srcSpans = spans
      .map(([ns, ne]) => [map[ns] ?? 0, map[ne] ?? src.length])
      .filter(([s, e]) => e > s)
      .sort((a, b) => a[0] - b[0]);
    if (!srcSpans.length) return src.trim();

    const merged = [srcSpans[0]];
    for (let i = 1; i < srcSpans.length; i++) {
      const prev = merged[merged.length - 1];
      if (srcSpans[i][0] <= prev[1]) {
        prev[1] = Math.max(prev[1], srcSpans[i][1]);
      } else {
        merged.push(srcSpans[i]);
      }
    }

    const strippedFromStart = merged[0][0] === 0;
    let out = "";
    let cursor = 0;
    for (const [s, e] of merged) {
      out += src.slice(cursor, s);
      if (out.length && !/\s$/.test(out)) out += " ";
      cursor = e;
    }
    out += src.slice(cursor);

    out = out
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\s+([,.;:!?])/g, "$1")
      .replace(/^[\s,.;:\-–•]+/, "")
      .replace(/[\s,;:\-–•]+$/, "")
      .trim();

    if (!out) return src.trim();

    if (strippedFromStart && out.length > 0) {
      out = out.charAt(0).toLocaleUpperCase("tr-TR") + out.slice(1);
    }
    return out;
  },

  extract(text) {
    const src = (text || "").trim();
    if (!src) {
      return { date: "", time: "", cleanText: "", cleanDateOnly: "", cleanTimeOnly: "", dateSpans: [], timeSpans: [] };
    }

    const { norm, map } = this._normalizeWithMap(src);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let date = "";
    let time = "";
    const dateSpans = [];
    const timeSpans = [];

    let timeNorm = norm;
    const maskRange = (s, e) => {
      timeNorm = timeNorm.slice(0, s) + " ".repeat(e - s) + timeNorm.slice(e);
    };

    const dmy = this._matchBounded(norm, "(\\d{1,2})[./](\\d{1,2})[./](20\\d{2})(?:'?(?:d[ae]|t[ae]))?");
    if (dmy) {
      const m = dmy.text.match(/^(\d{1,2})[./](\d{1,2})[./](20\d{2})/);
      if (m && this.isValid(+m[3], +m[2], +m[1])) {
        date = `${m[3]}-${DateUtils.pad(+m[2])}-${DateUtils.pad(+m[1])}`;
        dateSpans.push([dmy.start, dmy.end]);
        maskRange(dmy.start, dmy.end);
      }
    }

    if (!date) {
      const iso = this._matchBounded(norm, "(20\\d{2})-(\\d{1,2})-(\\d{1,2})(?:'?(?:d[ae]|t[ae]))?");
      if (iso) {
        const m = iso.text.match(/^(20\d{2})-(\d{1,2})-(\d{1,2})/);
        if (m && this.isValid(+m[1], +m[2], +m[3])) {
          date = `${m[1]}-${DateUtils.pad(+m[2])}-${DateUtils.pad(+m[3])}`;
          dateSpans.push([iso.start, iso.end]);
          maskRange(iso.start, iso.end);
        }
      }
    }

    if (!date) {
      const monthNames = Object.keys(this.months).join("|");
      const md = this._matchBounded(norm, `(\\d{1,2})\\s+(${monthNames})(?:\\s+(20\\d{2}))?(?:'?(?:d[ae]|t[ae]))?`);
      if (md) {
        const m = md.text.match(new RegExp(`^(\\d{1,2})\\s+(${monthNames})(?:\\s+(20\\d{2}))?`, "i"));
        if (m) {
          const d = +m[1];
          const mo = this.months[m[2].toLowerCase()];
          let y = m[3] ? +m[3] : now.getFullYear();
          if (this.isValid(y, mo, d)) {
            if (!m[3] && new Date(y, mo - 1, d) < DateUtils.addDays(today, -7)) y += 1;
            if (this.isValid(y, mo, d)) {
              date = `${y}-${DateUtils.pad(mo)}-${DateUtils.pad(d)}`;
              dateSpans.push([md.start, md.end]);
              maskRange(md.start, md.end);
            }
          }
        }
      }
    }

    if (!date) {
      const mBugun = this._matchBounded(norm, "bugun(?:'?(?:d[ae]|e))?");
      const mYarin = !mBugun ? this._matchBounded(norm, "yarin(?:'?(?:d[ae]|a))?|ertesi\\s+gun(?:'?(?:d[ae]|e))?") : null;
      const mObur = (!mBugun && !mYarin) ? this._matchBounded(norm, "obur\\s+gun|yarindan\\s+sonra") : null;

      if (mBugun) {
        date = DateUtils.toLocalDateStr(today);
        dateSpans.push([mBugun.start, mBugun.end]);
        maskRange(mBugun.start, mBugun.end);
      } else if (mYarin) {
        date = DateUtils.toLocalDateStr(DateUtils.addDays(today, 1));
        dateSpans.push([mYarin.start, mYarin.end]);
        maskRange(mYarin.start, mYarin.end);
      } else if (mObur) {
        date = DateUtils.toLocalDateStr(DateUtils.addDays(today, 2));
        dateSpans.push([mObur.start, mObur.end]);
        maskRange(mObur.start, mObur.end);
      } else {
        const nGun = this._matchBounded(norm, "(\\d+)\\s*gun\\s*sonra");
        if (nGun) {
          const cnt = parseInt(nGun.text, 10);
          date = DateUtils.toLocalDateStr(DateUtils.addDays(today, cnt));
          dateSpans.push([nGun.start, nGun.end]);
          maskRange(nGun.start, nGun.end);
        }
      }

      if (!date) {
        const hafta = this._matchBounded(norm, "haftaya|gelecek\\s+hafta|bir\\s+hafta\\s+sonra|1\\s+hafta\\s+sonra|\\d+\\s*hafta\\s*sonra");
        if (hafta) {
          const numM = hafta.text.match(/^(\d+)/);
          const weeks = numM ? parseInt(numM[1], 10) : 1;
          dateSpans.push([hafta.start, hafta.end]);
          maskRange(hafta.start, hafta.end);

          const wd = this._findWeekdayMatch(timeNorm);
          if (wd) {
            const daysUntilNextMon = ((8 - today.getDay()) % 7) || 7;
            const targetMonday = DateUtils.addDays(today, daysUntilNextMon + (weeks - 1) * 7);
            const monOffset = (wd.day + 6) % 7;
            date = DateUtils.toLocalDateStr(DateUtils.addDays(targetMonday, monOffset));
            dateSpans.push([wd.start, wd.end]);
            maskRange(wd.start, wd.end);
          } else {
            date = DateUtils.toLocalDateStr(DateUtils.addDays(today, weeks * 7));
          }
        }
      }

      if (!date) {
        const ay = this._matchBounded(norm, "(?:\\d+|bir)\\s+ay\\s+sonra|gelecek\\s+ay|obur\\s+ay");
        if (ay) {
          const numM = ay.text.match(/^(\d+)/);
          const monthsAhead = numM ? parseInt(numM[1], 10) : 1;
          date = DateUtils.toLocalDateStr(DateUtils.addMonths(today, monthsAhead));
          dateSpans.push([ay.start, ay.end]);
          maskRange(ay.start, ay.end);
        }
      }

      if (!date) {
        const wd = this._findWeekdayMatch(norm);
        if (wd) {
          let d = new Date(today);
          if (d.getDay() !== wd.day) {
            do {
              d = DateUtils.addDays(d, 1);
            } while (d.getDay() !== wd.day);
          }
          date = DateUtils.toLocalDateStr(d);
          dateSpans.push([wd.start, wd.end]);
          maskRange(wd.start, wd.end);
        }
      }
    }

    const saatFull = this._matchBounded(timeNorm, "saat\\s+([01]?\\d|2[0-3])(?:[.:]([0-5]\\d))?(?:'?(?:d[ae]|t[ae]))?");
    if (saatFull) {
      const m = saatFull.text.match(/^saat\s+([01]?\d|2[0-3])(?:[.:]([0-5]\d))?/i);
      if (m) {
        time = `${DateUtils.pad(+m[1])}:${m[2] || "00"}`;
        timeSpans.push([saatFull.start, saatFull.end]);
      }
    } else {
      const hmColon = this._matchBounded(timeNorm, "([01]?\\d|2[0-3]):([0-5]\\d)(?:'?(?:d[ae]|t[ae]))?");
      if (hmColon) {
        const m = hmColon.text.match(/^([01]?\d|2[0-3]):([0-5]\d)/);
        if (m) {
          time = `${DateUtils.pad(+m[1])}:${m[2]}`;
          timeSpans.push([hmColon.start, hmColon.end]);
        }
      } else {
        const hmDot = this._matchBounded(timeNorm, "([01]?\\d|2[0-3])\\.([0-5]\\d)(?:'?(?:d[ae]|t[ae]))?");
        if (hmDot) {
          const m = hmDot.text.match(/^([01]?\d|2[0-3])\.([0-5]\d)/);
          if (m) {
            time = `${DateUtils.pad(+m[1])}:${m[2]}`;
            timeSpans.push([hmDot.start, hmDot.end]);
          }
        }
      }
    }

    for (const [keyword, timeValue] of this.dayTimeEntries) {
      const kw = this._matchBounded(timeNorm, `${keyword}(?:'?(?:d[ae]|t[ae]|tan|ten|[ae]))?`);
      if (kw) {
        if (!time) time = timeValue;
        timeSpans.push([kw.start, kw.end]);
        break;
      }
    }

    const cleanText = this._stripSpans(src, map, [...dateSpans, ...timeSpans]);
    const cleanDateOnly = this._stripSpans(src, map, dateSpans);
    const cleanTimeOnly = this._stripSpans(src, map, timeSpans);

    return { date, time, cleanText, cleanDateOnly, cleanTimeOnly, dateSpans, timeSpans };
  },
};

class DataStoreClass {
  constructor(key) {
    this.key = key;
    this.state = null;
    this.listeners = new Set();
    this.apiEnabled = location.protocol === "http:" || location.protocol === "https:";
    this._settingsSyncTimer = null;
    this._saveTimer = null;
    this._saveDirty = false;
    this._writeChain = Promise.resolve();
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
      if (window.__AURORA_PRELOAD__ && typeof window.__AURORA_PRELOAD__ === "object") {
        const pre = window.__AURORA_PRELOAD__;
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
    // Desktop mode persists directly to SQLite and hydrates from __AURORA_PRELOAD__
    if (IS_DESKTOP_APP() && this.apiEnabled) return;
    try {
      localStorage.setItem(this.key, JSON.stringify(this.state));
    } catch (e) {
      console.error("Failed to persist appState:", e);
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

  async _apiRequest(path, method = "GET", body = null) {
    if (!this.apiEnabled) return null;
    try {
      const opts = { method, headers: { "Content-Type": "application/json" } };
      if (body !== null) opts.body = JSON.stringify(body);
      const res = await fetch(path, opts);
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async syncFromServer() {
    try {
      const remote = await this._apiRequest("/api/state", "GET");
      if (!remote) return;

      const remoteItems = Array.isArray(remote.items)
        ? remote.items.map((x) => this._normalize(x)).filter(Boolean)
        : [];
      const remoteSettings = { ...DEFAULT_STATE.userSettings, ...(remote.userSettings || {}) };

      const serverEmpty = remoteItems.length === 0 && !remoteSettings.name;
      const localHasData = this.state.items.length > 0 || Boolean(this.state.userSettings.name);
      if (serverEmpty && localHasData && !localStorage.getItem("auraSqliteMigrated")) {
        await this._apiRequest("/api/settings", "PUT", this.state.userSettings);
        for (const item of [...this.state.items].reverse()) {
          await this._apiRequest("/api/items", "POST", item);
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
    this._save(immediate);
    this._notify("settings", changedKeys);

    const buildPayload = () => {
      const copy = { ...this.state.userSettings };
      if (typeof copy.nvidiaApiKey === "string" && copy.nvidiaApiKey.includes("••••")) {
        delete copy.nvidiaApiKey;
      }
      return copy;
    };

    clearTimeout(this._settingsSyncTimer);
    if (immediate) {
      return this._enqueueWrite(() => this._apiRequest("/api/settings", "PUT", buildPayload()));
    }
    this._settingsSyncTimer = setTimeout(() => {
      this._enqueueWrite(() => this._apiRequest("/api/settings", "PUT", buildPayload()));
    }, 180);
    return Promise.resolve(null);
  }

  saveLastView(view) {
    if (!view) return;
    this._ensureState().userSettings.lastView = view;
    this._save(false);
    this._apiRequest("/api/settings", "PUT", { lastView: view });
  }

  getAllItems() {
    return [...this._ensureState().items];
  }

  getItemById(id) {
    return this._ensureState().items.find((i) => i.id === id) || null;
  }

  getItemsByDate(dateStr) {
    return DateUtils.sortByTime(this._ensureState().items.filter((i) => i.date === dateStr));
  }

  _enqueueWrite(fn) {
    this._writeChain = this._writeChain.then(() => fn()).catch(() => {});
    return this._writeChain;
  }

  whenWritesSettled() {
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

  createItem(payload) {
    const item = this._normalize({ ...payload, updatedAt: new Date().toISOString() });
    this.state.items.unshift(item);
    this._save();
    this._enqueueWrite(() => this._apiRequest("/api/items", "POST", item));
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
    this._enqueueWrite(() => this._apiRequest(`/api/items/${encodeURIComponent(id)}`, "PUT", updated));
    this._notify("items");
    this.syncExamPriorityFromItem(updated, { overwrite: Object.prototype.hasOwnProperty.call(partial || {}, "priority") });
    return updated;
  }

  deleteItem(id) {
    const prev = this.state.items.length;
    this.state.items = this.state.items.filter((i) => i.id !== id);
    if (this.state.items.length === prev) return false;
    this._save();
    this._enqueueWrite(() => this._apiRequest(`/api/items/${encodeURIComponent(id)}`, "DELETE"));
    this._notify("items");
    return true;
  }
}

const DataStore = new DataStoreClass(typeof STORAGE_KEY !== "undefined" ? STORAGE_KEY : "appState");

const Toast = {
  t: null,
  show(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("is-visible");
    clearTimeout(this.t);
    this.t = setTimeout(() => el.classList.remove("is-visible"), 2400);
  },
};

const ThemeManager = {
  _mediaBound: false,

  resolve(theme) {
    if (theme === "system") {
      return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
    return theme === "dark" ? "dark" : "light";
  },

  ensureSystemOption() {
    const container = $("themeSelector");
    if (!container || container.querySelector('[data-theme-choice="system"]')) return;
    const sibling = container.querySelector(".theme-option");
    let btn;
    if (sibling) {
      btn = sibling.cloneNode(true);
      btn.classList.remove("is-selected");
      btn.dataset.themeChoice = "system";
      btn.setAttribute("aria-checked", "false");
      const previewEl = btn.querySelector("[class*='preview'], [class*='swatch']");
      if (previewEl) {
        previewEl.className = previewEl.className
          .replace(/theme-preview-\S+/g, "")
          .replace(/is-light|is-dark/g, "")
          .trim() + " theme-preview-system";
        previewEl.innerHTML = "";
      }
      const titleEl = btn.querySelector("strong, .theme-name, .theme-title");
      const subEl = btn.querySelector("small, .theme-desc, .theme-sub, span:last-child");
      if (titleEl) {
        titleEl.textContent = "Sistem";
        if (subEl && subEl !== titleEl) subEl.textContent = "Cihaz temasına otomatik uyar";
      } else {
        const textNodes = Array.from(btn.querySelectorAll("span")).filter((el) => el !== previewEl);
        if (textNodes[0]) textNodes[0].textContent = "Sistem";
        if (textNodes[1]) textNodes[1].textContent = "Cihaz temasına otomatik uyar";
      }
    } else {
      btn = document.createElement("button");
      btn.type = "button";
      btn.className = "theme-option";
      btn.dataset.themeChoice = "system";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-checked", "false");
      btn.innerHTML = `
        <span class="theme-preview theme-preview-system" aria-hidden="true"></span>
        <span class="theme-option-text"><strong>Sistem</strong><small>Cihaz temasına otomatik uyar</small></span>
      `;
    }
    container.appendChild(btn);
  },

  initSystemListener() {
    if (this._mediaBound || !window.matchMedia) return;
    this._mediaBound = true;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (DataStore.getUserSettings().theme === "system") {
        this.apply("system");
      }
    };
    if (typeof mq.addEventListener === "function") mq.addEventListener("change", onChange);
    else if (typeof mq.addListener === "function") mq.addListener(onChange);
  },

  apply(theme) {
    const choice = theme === "dark" || theme === "system" ? theme : "light";
    const effective = this.resolve(choice);
    if (effective === "dark") document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    document.querySelectorAll("#themeSelector .theme-option").forEach((btn) => {
      const sel = btn.dataset.themeChoice === choice;
      btn.classList.toggle("is-selected", sel);
      btn.setAttribute("aria-checked", String(sel));
    });
  },

  set(theme) {
    if (theme !== "light" && theme !== "dark" && theme !== "system") return;
    DataStore.updateUserSettings({ theme });
    this.apply(theme);
  },

  toggle() {
    const effective = this.resolve(DataStore.getUserSettings().theme);
    this.set(effective === "dark" ? "light" : "dark");
  },
};

const PerfManager = {
  isLite: false,
  isSwitchingView: false,
  _switchTimer: null,

  detectLite() {
    try {
      const pref = localStorage.getItem("auroraPerfMode");
      if (pref === "lite") return true;
      if (pref === "full") return false;
    } catch (_) {}

    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return true;
    }
    if (typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 2) {
      return true;
    }
    if (typeof navigator.deviceMemory === "number" && navigator.deviceMemory <= 2) {
      return true;
    }

    // Detect software WebGL renderers to enable lite performance mode
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl", { failIfMajorPerformanceCaveat: false })
        || c.getContext("experimental-webgl");
      if (!gl) return true;
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      let renderer = "";
      if (dbg) {
        renderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "");
      }
      const loseExt = gl.getExtension("WEBGL_lose_context");
      if (loseExt) loseExt.loseContext();
      if (/swiftshader|llvmpipe|software|microsoft basic render|mesa offscreen|subzero/i.test(renderer)) {
        return true;
      }
    } catch (_) {
      return true;
    }
    return false;
  },

  init() {
    this.isLite = this.detectLite();
    document.documentElement.classList.toggle("perf-lite", this.isLite);
    window.AuroraPerf = this;
  },

  setMode(mode) {
    try {
      if (mode === "auto") localStorage.removeItem("auroraPerfMode");
      else if (mode === "lite" || mode === "full") localStorage.setItem("auroraPerfMode", mode);
    } catch (_) {}
    this.isLite = this.detectLite();
    document.documentElement.classList.toggle("perf-lite", this.isLite);
    window.dispatchEvent(new CustomEvent("aurora:perfchange", { detail: { isLite: this.isLite, mode } }));
  },

  beginViewSwitch(durationMs = 160) {
    this.isSwitchingView = true;
    document.documentElement.classList.add("is-switching-view");
    clearTimeout(this._switchTimer);
    this._switchTimer = setTimeout(() => {
      this.isSwitchingView = false;
      document.documentElement.classList.remove("is-switching-view");
    }, durationMs);
  },
};

const ViewScheduler = {
  dirty: { home: true, calendar: true, notes: true, holidays: false, "aurora-ai": true, "ai-profile": true, settings: true },
  _rafId: null,

  markDirty(...views) {
    views.forEach((v) => {
      if (v in this.dirty) this.dirty[v] = true;
    });
    const active = Router.currentView;
    if (active && this.dirty[active]) {
      this._scheduleFlush(active);
    }
  },

  _scheduleFlush(view) {
    if (this._rafId) return;
    this._rafId = requestAnimationFrame(() => {
      this._rafId = null;
      this.flush(Router.currentView || view);
    });
  },

  flush(view) {
    if (!view || !this.dirty[view]) return;
    this.dirty[view] = false;
    if (view === "home") {
      HomeView.renderRoleBadge();
      HomeView.renderTodayPlans();
      ClockManager.render(true);
    } else if (view === "calendar") {
      CalendarView.render();
    } else if (view === "notes") {
      const nGrid = $("notesGrid");
      if (nGrid && nGrid.childElementCount > 0) {
        requestAnimationFrame(() => {
          if (Router.currentView === "notes") NotesView.render();
        });
      } else {
        NotesView.render();
      }
    } else if (view === "settings") {
      SettingsView.syncRole(true);
    } else if (view === "holidays") {
      if (typeof HolidayEngine !== "undefined" && typeof HolidayEngine.renderAll === "function") {
        HolidayEngine.renderAll();
      }
    } else if (view === "ai-profile") {
      if (typeof AiProfileManager !== "undefined") AiProfileManager.renderForm();
    } else if (view === "aurora-ai") {
      if (typeof AuroraAiHub !== "undefined") AuroraAiHub.onEnterView();
    }
  },
};

const Router = {
  get validViews() {
    return ["home", "calendar", "notes", "holidays", "aurora-ai", "vision", "ai-profile", "settings"];
  },

  refreshElements() {
    this._panels = Array.from(document.querySelectorAll(".view[data-view-panel]"));
    this._navButtons = Array.from(document.querySelectorAll(".nav-item[data-view]"));
  },
  currentView: "",
  _panels: null,
  _navButtons: null,

  _canOpenView(view) {
    if (!view || !this.validViews.includes(view)) return false;
    if (view === "vision" || view === "ai-profile") {
      if (document.querySelector('.view[data-view-panel="aurora-ai"]')) return true;
    }
    return Boolean(document.querySelector(`.view[data-view-panel="${view}"]`));
  },

  _resolveInitialView() {
    const hashView = window.location.hash.replace(/^#/, "").trim();
    if (this._canOpenView(hashView)) return hashView;
    const sessView = sessionStorage.getItem("activeView");
    if (this._canOpenView(sessView)) return sessView;
    const dbView = DataStore.getUserSettings()?.lastView;
    if (this._canOpenView(dbView)) return dbView;
    let localView = "";
    try { localView = localStorage.getItem("auroraLastView") || ""; } catch (_) {}
    if (this._canOpenView(localView)) return localView;
    return "home";
  },

  init() {
    this._panels = Array.from(document.querySelectorAll(".view[data-view-panel]"));
    this._navButtons = Array.from(document.querySelectorAll(".nav-item[data-view]"));

    this._navButtons.forEach((btn) => {
      btn.addEventListener("click", () => this.navigate(btn.dataset.view));
    });

    window.addEventListener("hashchange", () => {
      const target = window.location.hash.replace(/^#/, "").trim() || "home";
      if (this.validViews.includes(target)) {
        this.navigate(target, { updateHash: false });
      }
    });

    const initial = this._resolveInitialView();
    this.navigate(initial, { updateHash: false, isInitial: true });
    if (window.location.hash !== `#${initial}`) {
      history.replaceState(null, "", `#${initial}`);
    }
  },

  navigate(view, { updateHash = true, isInitial = false } = {}) {
    let openPersonalizeAfter = false;
    if ((view === "vision" || view === "ai-profile") && document.querySelector('.view[data-view-panel="aurora-ai"]')) {
      openPersonalizeAfter = view === "ai-profile";
      view = "aurora-ai";
    }
    const panels = this._panels || Array.from(document.querySelectorAll(".view[data-view-panel]"));
    const navButtons = this._navButtons || Array.from(document.querySelectorAll(".nav-item[data-view]"));
    const panel = panels.find((p) => p.dataset.viewPanel === view);
    if (!panel) return;
    if (this.currentView === view && !isInitial) return;

    if (!isInitial) {
      PerfManager.beginViewSwitch(160);
    }

    this.currentView = view;
    document.documentElement.classList.toggle("is-aurora-ai-view", view === "aurora-ai");
    panels.forEach((p) => p.classList.toggle("is-active", p === panel));
    navButtons.forEach((b) => {
      const active = b.dataset.view === view;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", String(active));
    });
    sessionStorage.setItem("activeView", view);
    try { localStorage.setItem("auroraLastView", view); } catch (_) {}
    if (!isInitial) {
      DataStore.saveLastView(view);
    }
    if (updateHash && window.location.hash !== `#${view}`) {
      window.location.hash = view;
    }

    // Flush deferred render for target view if marked dirty while hidden
    if (!isInitial) {
      ViewScheduler.flush(view);
      if (view === "home") ClockManager.render(true);
      const mainEl = document.querySelector(".main-content");
      if (mainEl && mainEl.scrollTop > 0) mainEl.scrollTop = 0;
      if (window.scrollY > 0) window.scrollTo(0, 0);
    }
    if (openPersonalizeAfter && typeof AuroraAiHub !== "undefined") {
      setTimeout(() => AuroraAiHub.openSettingsDrawer(), 40);
    }
  },
};

const ClockManager = {
  timer: null,
  lastDate: "",
  lastMinute: "",
  _timeFormatter: new Intl.DateTimeFormat("tr-TR", {
    hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
  }),
  greeting(h) {
    if (h >= 5 && h <= 11) return "Günaydın";
    if (h >= 12 && h <= 17) return "İyi öğlenler";
    if (h >= 18 && h <= 22) return "İyi akşamlar";
    return "İyi geceler";
  },
  render(forceDom = false) {
    if (!forceDom && (document.hidden || document.documentElement.classList.contains("desktop-sleeping"))) {
      return;
    }
    const now = new Date();
    const today = DateUtils.toLocalDateStr(now);
    const isHomeVisible = forceDom || !Router.currentView || Router.currentView === "home";

    if (isHomeVisible) {
      const name = DataStore.getUserSettings().name.trim();
      const g = this.greeting(now.getHours());
      const greetEl = $("greetingTitle");
      const nextGreet = name ? `${g}, ${name}` : g;
      if (greetEl && greetEl.textContent !== nextGreet) greetEl.textContent = nextGreet;

      const dateEl = $("liveDate");
      if (dateEl && (forceDom || this.lastDate !== today || !dateEl.textContent)) {
        dateEl.textContent = DateUtils.formatLongTurkish(now);
      }

      const clockEl = $("liveClock");
      if (clockEl) {
        clockEl.textContent = this._timeFormatter.format(now);
        clockEl.setAttribute("datetime", now.toISOString());
      }
    }

    const minuteKey = `${today} ${DateUtils.pad(now.getHours())}:${DateUtils.pad(now.getMinutes())}`;
    const dateChanged = Boolean(this.lastDate && this.lastDate !== today);
    const minuteChanged = Boolean(this.lastMinute && this.lastMinute !== minuteKey);
    if ((forceDom || minuteChanged || dateChanged) && typeof AmbientAiManager !== "undefined") {
      AmbientAiManager.updateLiveClock(now);
    }
    if (dateChanged) {
      ViewScheduler.markDirty("home", "calendar", "notes");
    } else if (minuteChanged) {
      const hasTimedToday = DataStore.getItemsByDate(today).some((it) => !it.completed && it.time);
      if (hasTimedToday) {
        ViewScheduler.markDirty("home", "notes");
      }
      if (Router.currentView === "calendar") {
        if (typeof CalendarView !== "undefined" && CalendarView.viewMode === "timeline") {
          CalendarView.tickNowLine();
        } else if (typeof CalendarView !== "undefined") {
          const calForm = $("calItemForm");
          const isTypingInCal = Boolean(calForm && calForm.contains(document.activeElement));
          if (!isTypingInCal) ViewScheduler.markDirty("calendar");
        }
      } else {
        ViewScheduler.dirty.calendar = true;
      }
    }
    this.lastDate = today;
    this.lastMinute = minuteKey;
  },
  start() {
    this.render();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.render(), 1000);
  },
};

const parseTags = (raw) => (raw || "").split(",").map((t) => t.trim()).filter(Boolean);

const renderPriorityBadge = (priority, { compact = false } = {}) => {
  const p = Number(priority) || 0;
  if (p === 0) return "";
  const labels = { 1: "Düşük", 2: "Orta", 3: "Kritik" };
  const classNames = { 1: "prio-badge prio-1", 2: "prio-badge prio-2", 3: "prio-badge prio-3" };
  if (compact) {
    return `<span class="${classNames[p]} is-dot-only" title="Önem: ${labels[p]}" aria-label="Önem: ${labels[p]}"></span>`;
  }
  return `<span class="${classNames[p]}" aria-label="Önem: ${labels[p]}"><span class="prio-dot" aria-hidden="true"></span>${labels[p]}</span>`;
};

const createPriorityBadgeNode = (priority, { compact = false } = {}) => {
  const p = Number(priority) || 0;
  if (p === 0) return null;
  const labels = { 1: "Düşük", 2: "Orta", 3: "Kritik" };
  const span = document.createElement("span");
  span.className = `prio-badge prio-${p}${compact ? " is-dot-only" : ""}`;
  span.setAttribute("aria-label", `Önem: ${labels[p]}`);
  if (compact) {
    span.title = `Önem: ${labels[p]}`;
    return span;
  }
  const dot = document.createElement("span");
  dot.className = "prio-dot";
  dot.setAttribute("aria-hidden", "true");
  span.append(dot, document.createTextNode(labels[p]));
  return span;
};

const VoiceInput = {
  _activeRec: null,
  _activeBtn: null,

  isSupported() {
    // SpeechRecognition is unavailable in desktop WebView2; restrict to web browsers
    if (IS_DESKTOP_APP()) return false;
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  },

  stop() {
    if (this._activeRec) {
      try { this._activeRec.stop(); } catch (_) {}
      this._activeRec = null;
    }
    if (this._activeBtn) {
      this._activeBtn.classList.remove("is-listening");
      this._activeBtn.setAttribute("aria-pressed", "false");
      this._activeBtn = null;
    }
  },

  toggle(btn, targetInput, onUpdate) {
    if (!this.isSupported()) return;
    if (this._activeBtn === btn && this._activeRec) {
      this.stop();
      return;
    }
    this.stop();
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    try {
      const rec = new Rec();
      rec.lang = "tr-TR";
      rec.interimResults = true;
      rec.continuous = false;
      const baseText = (targetInput?.value || "").trim();
      this._activeRec = rec;
      this._activeBtn = btn;
      btn.classList.add("is-listening");
      btn.setAttribute("aria-pressed", "true");
      Toast.show("Dinliyorum... Türkçe konuşabilirsin");

      rec.onresult = (ev) => {
        let finalTranscript = "";
        let interimTranscript = "";
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const t = ev.results[i][0]?.transcript || "";
          if (ev.results[i].isFinal) finalTranscript += t;
          else interimTranscript += t;
        }
        const spoken = (finalTranscript || interimTranscript).trim();
        if (targetInput && spoken) {
          targetInput.value = baseText ? `${baseText} ${spoken}` : spoken;
          if (typeof onUpdate === "function") onUpdate();
        }
      };

      rec.onerror = (ev) => {
        const code = ev?.error || "";
        if (code === "not-allowed" || code === "service-not-allowed") {
          Toast.show("Mikrofon izni verilmedi");
        } else if (code !== "aborted" && code !== "no-speech") {
          Toast.show("Ses algılanamadı, tekrar dene");
        }
        this.stop();
      };

      rec.onend = () => {
        this.stop();
        targetInput?.focus();
      };

      rec.start();
    } catch (_) {
      this.stop();
      Toast.show("Mikrofon başlatılamadı");
    }
  },
};

function stripPriorityStarsInDom(root = document) {
  const map = { "0": "Önem Yok", "1": "Düşük", "2": "Orta", "3": "Kritik" };
  root.querySelectorAll('select[id*="Priority"], select[id*="priority"], select.vision-confirm-item-priority-select').forEach((sel) => {
    Array.from(sel.options).forEach((opt) => {
      if (opt.value in map) opt.textContent = map[opt.value];
    });
  });
}

const createActionButtons = (onEdit, onDelete) => {
  const wrap = document.createElement("div");
  wrap.className = "day-item-actions";

  const editBtn = document.createElement("button");
  editBtn.type = "button";
  editBtn.className = "icon-action-btn";
  editBtn.title = "Düzenle";
  editBtn.setAttribute("aria-label", "Düzenle");
  editBtn.innerHTML = ICON_EDIT;
  if (typeof onEdit === "function") editBtn.addEventListener("click", onEdit);

  const delBtn = document.createElement("button");
  delBtn.type = "button";
  delBtn.className = "icon-action-btn is-danger";
  delBtn.title = "Sil";
  delBtn.setAttribute("aria-label", "Sil");
  delBtn.innerHTML = ICON_DELETE;
  if (typeof onDelete === "function") delBtn.addEventListener("click", onDelete);

  wrap.append(editBtn, delBtn);
  return wrap;
};

const createCompleteButton = (item) => {
  const isDone = Boolean(item.completed);
  const checkBtn = document.createElement("button");
  checkBtn.type = "button";
  checkBtn.className = "note-check-btn" + (isDone ? " checked" : "");
  checkBtn.setAttribute("data-toggle-complete", item.id);
  checkBtn.setAttribute("aria-label", isDone ? "Tamamlandı işaretini kaldır" : "Tamamlandı işaretle");
  checkBtn.title = isDone ? "Tamamlandı işaretini kaldır" : "Tamamlandı işaretle";
  checkBtn.innerHTML = isDone ? ICON_CHECK : "";
  return checkBtn;
};

const HomeView = {
  init() {
    this.bindQuickPlan();
    this.renderRoleBadge();
    if (Router.currentView === "home") {
      ViewScheduler.dirty.home = false;
      this.renderTodayPlans();
    } else {
      ViewScheduler.dirty.home = true;
    }
  },

  renderRoleBadge() {
    const role = DataStore.getUserSettings().role;
    const badge = $("homeRoleBadge");
    if (badge) badge.textContent = ROLE_LABELS[role] || ROLE_LABELS.student;
  },

  renderTodayPlans() {
    const countEl = $("todayPlansCount");
    const bodyEl = $("todayPlansBody");
    const progressWrap = $("todayProgressWrap");
    const progressText = $("todayProgressText");
    const progressPct = $("todayProgressPct");
    const progressFill = $("todayProgressFill");
    if (!countEl || !bodyEl) return;

    const today = DateUtils.toLocalDateStr();
    const items = DataStore.getItemsByDate(today);
    countEl.textContent = `${items.length} kayıt`;

    if (!items.length) {
      if (progressWrap) progressWrap.classList.add("is-hidden");
      bodyEl.innerHTML = `<p class="placeholder-text">Bugüne ait kayıtlı bir plan yok. Yukarıdaki alandan veya Takvim/Notlar sekmesinden ekleyebilirsin.</p>`;
      return;
    }

    const now = new Date();
    const doneCount = items.filter((it) => Boolean(it.completed)).length;
    const passedCount = items.filter((it) => !it.completed && DateUtils.getTimeState(it, now).state === "passed").length;
    const pct = Math.round((doneCount / items.length) * 100);
    const passedPct = Math.min(Math.round((passedCount / items.length) * 100), 100 - pct);

    if (progressWrap) progressWrap.classList.remove("is-hidden");
    if (progressText) {
      progressText.textContent = passedCount > 0
        ? `${doneCount}/${items.length} tamamlandı • ${passedCount} süresi geçti`
        : `${doneCount}/${items.length} tamamlandı`;
    }
    if (progressPct) progressPct.textContent = `%${pct}`;
    if (progressFill) {
      progressFill.style.width = `${pct}%`;
      const bar = progressFill.parentElement;
      if (bar) {
        let passedBar = $("todayProgressPassed");
        if (!passedBar) {
          passedBar = document.createElement("div");
          passedBar.id = "todayProgressPassed";
          passedBar.className = "today-progress-passed";
          bar.appendChild(passedBar);
        }
        passedBar.style.width = `${passedPct}%`;
        passedBar.title = passedCount > 0 ? `${passedCount} kaydın saati geçti` : "";
      }
    }

    const ul = document.createElement("ul");
    ul.className = "plan-mini-list";
    items.forEach((item) => {
      const timeInfo = DateUtils.getTimeState(item, now);
      const timeStateClass = DateUtils.getTimeStateClass(item, now);
      const li = document.createElement("li");
      li.className = "plan-mini-row" + (item.completed ? " is-completed" : "") + (timeStateClass ? ` ${timeStateClass}` : "");

      const checkBtn = createCompleteButton(item);
      li.appendChild(checkBtn);

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "plan-mini-item";
      btn.addEventListener("click", () => {
        CalendarView.focusDate(today);
        Router.navigate("calendar");
      });

      const left = document.createElement("span");
      left.className = "plan-mini-left";
      const dot = document.createElement("span");
      dot.className = `card-dot ${item.type === "event" ? "dot-accent" : "dot-secondary"}`;
      const title = document.createElement("span");
      title.className = "plan-mini-title";
      title.textContent = item.title;
      left.append(dot, title);

      const right = document.createElement("span");
      right.className = "plan-mini-right";
      const prioHtml = renderPriorityBadge(item.priority);
      if (prioHtml) {
        const temp = document.createElement("span");
        temp.innerHTML = prioHtml;
        if (temp.firstElementChild) right.appendChild(temp.firstElementChild);
      }
      const time = document.createElement("span");
      time.className = `plan-mini-time${item.time ? "" : " is-allday"}${timeStateClass ? ` ${timeStateClass}` : ""}`;
      time.textContent = item.time
        ? (timeInfo.state === "passed" ? `${item.time} • Geçti` : item.time)
        : "Tüm Gün";
      right.appendChild(time);

      btn.append(left, right);
      li.appendChild(btn);
      ul.appendChild(li);
    });

    bodyEl.innerHTML = "";
    bodyEl.appendChild(ul);
  },

  bindQuickPlan() {
    const form = $("quickPlanForm");
    const input = $("quickPlanInput");
    const hint = $("quickPlanDetectedHint");
    const defaultHint = "Enter ile gönder • Tarih ve saat otomatik algılanır • Ctrl+V ile ekran görüntüsü yapıştır";

    let detectState = { signature: "", mode: "apply", parsed: null };

    const formatDetectedLabel = (d) => {
      const parts = [];
      if (d.date) parts.push(DateUtils.formatFriendlyTurkish(d.date));
      if (d.time) parts.push(d.time);
      return parts.join(" ");
    };

    const renderHint = () => {
      if (!hint) return;
      const d = detectState.parsed;
      if (!d || (!d.date && !d.time)) {
        hint.textContent = defaultHint;
        hint.classList.remove("is-detected");
        return;
      }

      const label = formatDetectedLabel(d);
      hint.classList.add("is-detected");

      if (detectState.mode === "apply") {
        hint.innerHTML = `
          <span class="detect-prompt">
            <span class="detect-question">${escapeHtml(label)} mı?</span>
            <button type="button" class="detect-chip is-selected" data-quick-detect="apply" title="Tarih/saat uygulanır ve metinden temizlenir">${ICON_CHECK}<span>Evet</span></button>
            <button type="button" class="detect-chip" data-quick-detect="ignore" title="Tarih/saat uygulama, metni olduğu gibi kaydet">${ICON_CLOSE}<span>Hayır</span></button>
          </span>
        `;
      } else {
        hint.innerHTML = `
          <span class="detect-prompt is-ignored">
            <span class="detect-question">Tarih uygulanmayacak (metin korunur)</span>
            <button type="button" class="detect-chip" data-quick-detect="apply">${AURORA_ICONS.undo}<span>${escapeHtml(label)} uygula</span></button>
          </span>
        `;
      }
    };

    const update = () => {
      if (!input) return;
      input.style.height = "auto";
      input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
      const d = DateTimeParser.extract(input.value);
      const sig = `${d.date}|${d.time}`;
      if (sig !== detectState.signature) {
        detectState = { signature: sig, mode: "apply", parsed: d };
      } else {
        detectState.parsed = d;
      }
      renderHint();
    };

    hint?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-quick-detect]");
      if (!btn) return;
      e.preventDefault();
      e.stopPropagation();
      detectState.mode = btn.getAttribute("data-quick-detect") === "ignore" ? "ignore" : "apply";
      renderHint();
      input?.focus();
    });

    // Mount voice input trigger when browser SpeechRecognition is supported
    const qpSubmit = form?.querySelector('button[type="submit"]');
    if (qpSubmit && VoiceInput.isSupported() && !$("quickPlanVoiceBtn")) {
      const micBtn = document.createElement("button");
      micBtn.type = "button";
      micBtn.id = "quickPlanVoiceBtn";
      micBtn.className = "quick-voice-btn";
      micBtn.title = "Sesli giriş (Türkçe konuşarak plan veya not ekle)";
      micBtn.setAttribute("aria-label", "Sesli giriş");
      micBtn.setAttribute("aria-pressed", "false");
      micBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"></path><path d="M19 10v2a7 7 0 0 1-14 0v-2"></path><line x1="12" y1="19" x2="12" y2="23"></line><line x1="8" y1="23" x2="16" y2="23"></line></svg>`;
      qpSubmit.insertAdjacentElement("beforebegin", micBtn);
      micBtn.addEventListener("click", () => VoiceInput.toggle(micBtn, input, update));
    }

    input?.addEventListener("input", update);
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        form?.requestSubmit();
      }
    });

    document.querySelectorAll(".suggestion-chips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        if (!input) return;
        input.value = chip.dataset.suggestion || chip.textContent.trim();
        update();
        input.focus();
      });
    });

    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = input?.value.trim();
      if (!text) return input?.focus();

      if (detectState.mode === "ignore") {
        DataStore.createItem({
          type: "note",
          title: text.split("\n")[0].slice(0, 70),
          content: text,
          date: "",
          time: "",
          tags: [],
          priority: 0,
        });
        input.value = "";
        detectState = { signature: "", mode: "apply", parsed: null };
        update();
        Toast.show("Tarihsiz not olarak kaydedildi");
        return;
      }

      const hasCompoundClause = /(?:,\s*(?:bir\s+de|ayrıca|ayrica|bi\s+de)|\b(?:ayrıca|ayrica|bir\s+de|bi\s+de|ve\s+bir\s+de)\b|;|\n)/i.test(text);
      let d = DateTimeParser.extract(text);

      const settings = DataStore.getUserSettings();
      const hasApiKey = Boolean(settings.hasApiKey || (settings.nvidiaApiKey && settings.nvidiaApiKey.trim().length > 0));
      const needsAiFallback = (hasCompoundClause || !d.date || !d.time) && hasApiKey;
      let multiParsed = null;

      if (needsAiFallback) {
        const submitBtn = form.querySelector('button[type="submit"]');
        const originalBtnHtml = submitBtn ? submitBtn.innerHTML : "";
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.innerHTML = `<span class="inline-spinner"></span>Ayrıştırılıyor...`;
        }

        try {
          const todayStr = DateUtils.toLocalDateStr();
          const weekdays = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
          const weekday = weekdays[new Date().getDay()];

          const res = await fetch("/api/ai/parse-quick", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text, today: todayStr, weekday }),
          });

          if (res.ok) {
            const data = await res.json();
            if (!data.fallback && Array.isArray(data.items) && data.items.length > 1) {
              multiParsed = data.items;
            } else if (!data.fallback && data.parsed) {
              const p = data.parsed;
              d = {
                ...d,
                date: d.date || p.date || "",
                time: d.time || p.time || "",
                _aiTitle: p.title,
                _aiType: p.type,
                _aiPriority: p.priority,
                _aiDurationMin: p.durationMin,
                _aiDescription: p.description,
                _aiTags: Array.isArray(p.tags) ? p.tags : [],
              };
            }
          }
        } catch (err) {
          console.warn("[QuickPlan] AI fallback başarısız:", err);
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = originalBtnHtml;
          }
        }
      }

      // Local multi-clause splitter fallback
      if (!multiParsed && hasCompoundClause) {
        const parts = text
          .split(/(?:,\s*(?:bir\s+de|ayrıca|ayrica|bi\s+de)\s+|\s+(?:ayrıca|ayrica|bir\s+de|bi\s+de|ve\s+bir\s+de)\s+|\s*;\s*|\n+)/i)
          .map((s) => s.trim())
          .filter((s) => s.length >= 3);
        if (parts.length > 1) {
          multiParsed = parts.slice(0, 5).map((chunk) => {
            const pd = DateTimeParser.extract(chunk);
            const isNoteHint = /\b(?:not\s+al|fikir|fikri|notu)\b/i.test(chunk) && !pd.date && !pd.time;
            return {
              title: (pd.cleanText || chunk).slice(0, 70),
              description: pd.cleanText || chunk,
              date: isNoteHint ? "" : (pd.date || ""),
              time: pd.time || "",
              type: isNoteHint ? "note" : (pd.time || pd.date ? "event" : "note"),
              priority: /\b(?:acil|kritik|önemli|onemli)\b/i.test(chunk) ? 3 : 0,
              durationMin: 60,
              tags: [],
            };
          });
        }
      }

      if (Array.isArray(multiParsed) && multiParsed.length > 1) {
        let evCount = 0;
        let noteCount = 0;
        multiParsed.forEach((p) => {
          const itemType = p.type === "event" ? "event" : "note";
          if (itemType === "event") evCount += 1;
          else noteCount += 1;
          DataStore.createItem({
            type: itemType,
            title: String(p.title || "Plan").trim().slice(0, 70),
            content: String(p.description || p.title || "").trim(),
            date: p.date || "",
            time: p.time || "",
            durationMin: Number(p.durationMin) || 60,
            tags: Array.isArray(p.tags) ? p.tags.slice(0, 2) : [],
            priority: [0, 1, 2, 3].includes(Number(p.priority)) ? Number(p.priority) : 0,
          });
        });
        input.value = "";
        detectState = { signature: "", mode: "apply", parsed: null };
        update();
        const detail = [evCount ? `${evCount} etkinlik` : "", noteCount ? `${noteCount} not` : ""].filter(Boolean).join(", ");
        Toast.show(`${multiParsed.length} kayıt otomatik ayrıştırıldı (${detail})`);
        return;
      }

      const targetDate = d.date || DateUtils.toLocalDateStr();
      const itemType = d._aiType === "event" || d._aiType === "note"
        ? d._aiType
        : (d.time ? "event" : "note");
      const cleanedBase = (d.cleanText && d.cleanText.trim()) || text;
      const rawAiTitle = (d._aiTitle && d._aiTitle.trim()) || "";
      const cleanAiTitle = rawAiTitle ? (DateTimeParser.extract(rawAiTitle).cleanText || rawAiTitle) : "";
      const title = cleanAiTitle || cleanedBase.split("\n")[0].slice(0, 70);
      const content = (d._aiDescription && d._aiDescription.trim()) ? d._aiDescription.trim() : cleanedBase;
      const priority = (typeof d._aiPriority === "number" && [0, 1, 2, 3].includes(d._aiPriority)) ? d._aiPriority : 0;
      const tags = Array.isArray(d._aiTags) ? d._aiTags.slice(0, 2) : [];

      DataStore.createItem({
        type: itemType,
        title,
        content,
        date: targetDate,
        time: d.time || "",
        durationMin: Number(d._aiDurationMin) || 60,
        tags,
        priority,
      });

      input.value = "";
      detectState = { signature: "", mode: "apply", parsed: null };
      update();
      const timeSuffix = d.time ? ` • ${d.time}` : "";
      Toast.show(d.date ? `Plan ${DateUtils.formatFriendlyTurkish(targetDate)}${timeSuffix} olarak eklendi` : "Bugünkü planlara eklendi");
    });
  },
};

const NotesView = {
  query: "",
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
      // Pre-build the notes DOM during idle time so first tab switch is frame-drop free
      const prewarm = () => {
        if (ViewScheduler.dirty.notes && Router.currentView !== "notes") {
          ViewScheduler.dirty.notes = false;
          this.render();
        }
      };
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(prewarm, { timeout: 650 });
      } else {
        setTimeout(prewarm, 260);
      }
    }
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
        if (parts.length) Toast.show(`${parts.join(" • ")} olarak ayarlandı`);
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
          const hay = [item.title, item.content, item.tags.join(" "), item.date].join(" ").toLocaleLowerCase("tr-TR");
          if (!hay.includes(this.query)) return false;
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
    this._lastRenderSig = renderSig;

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
        ? (item.time ? `${DateUtils.formatShortTurkish(item.date)} • ${item.time}` : DateUtils.formatShortTurkish(item.date))
        : "Tarihsiz";

      footer.append(tagsWrap, meta);
      card.appendChild(footer);
      return card;
    };

    const renderToken = (this._renderToken = (this._renderToken || 0) + 1);
    const wasPastOpen = Boolean(grid.querySelector(".notes-past-section")?.open);
    const INITIAL_BATCH = 16;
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
        if (pastHydrated || !pastGrid) return;
        pastHydrated = true;
        const pastFrag = document.createDocumentFragment();
        pastItems.forEach((item) => pastFrag.appendChild(createCard(item, true)));
        pastGrid.appendChild(pastFrag);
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

    if (remainingBatch.length) {
      requestAnimationFrame(() => {
        if (this._renderToken !== renderToken) return;
        const restFrag = document.createDocumentFragment();
        remainingBatch.forEach((item) => restFrag.appendChild(createCard(item, false)));
        if (pastSection && pastSection.parentNode === grid) {
          grid.insertBefore(restFrag, pastSection);
        } else {
          grid.appendChild(restFrag);
        }
      });
    }
  },
};
const CalendarView = {
  year: new Date().getFullYear(),
  month: new Date().getMonth(),
  selectedDate: DateUtils.toLocalDateStr(),
  editingId: null,
  _editingOriginalDate: "",
  _editingOriginalTime: "",
  viewMode: "month", // "month" | "timeline"
  _gridDirty: true,
  _lastScheduleData: null,
  _scheduleReqId: 0,
  _timelineScrollTop: null,
  _timelineLastDate: "",
  _tlStartHour: 0,
  _tlEndHour: 24,
  _tlSelection: null,
  _tlDragState: null,

  init() {
    this.mountSmartControls();
    $("calPrevBtn")?.addEventListener("click", () => {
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
        this.clearTimelineSelection();
      }
    });
    this.bindForm();

    let resizeTimer = null;
    window.addEventListener("resize", () => {
      if (Router.currentView !== "calendar") return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (window.innerWidth <= 768) this.renderMobileUpcoming();
      }, 180);
    }, { passive: true });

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
    const presetVals = new Set(["30", "45", "60", "90", "120", "180", "240", "300", "360", "480", "720"]);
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
    if (this._validatingDt) return true;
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
    const today = DateUtils.toLocalDateStr();
    if ($("calEditId")) $("calEditId").value = "";
    if ($("calItemType")) $("calItemType").value = "event";
    if ($("calItemTime")) {
      $("calItemTime").value = "";
      this.syncPickerDisplay($("calItemTime"));
    }
    if ($("calItemTitle")) $("calItemTitle").value = "";
    if ($("calItemContent")) $("calItemContent").value = "";
    if ($("calItemDate")) {
      $("calItemDate").min = today;
      $("calItemDate").value = this.selectedDate;
      this.syncPickerDisplay($("calItemDate"));
    }
    if ($("calItemTags")) $("calItemTags").value = "";
    if ($("calItemPriority")) $("calItemPriority").value = "0";
    this.setDurationUi(60);
    if ($("calFormTitle")) $("calFormTitle").textContent = "Bu Güne Kayıt Ekle";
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
    if ($("calItemType")) $("calItemType").value = item.type;
    if ($("calItemTime")) {
      $("calItemTime").value = item.time;
      this.syncPickerDisplay($("calItemTime"));
    }
    if ($("calItemTitle")) $("calItemTitle").value = item.title;
    if ($("calItemContent")) $("calItemContent").value = item.content;
    if ($("calItemDate")) {
      $("calItemDate").value = item.date || this.selectedDate;
      this.syncPickerDisplay($("calItemDate"));
    }
    if ($("calItemTags")) $("calItemTags").value = item.tags.join(", ");
    if ($("calItemPriority")) $("calItemPriority").value = String(item.priority ?? 0);
    this.setDurationUi(item.durationMin || 60);
    if ($("calFormTitle")) $("calFormTitle").textContent = "Kaydı Düzenle";
    if ($("calFormSubmitBtn")) $("calFormSubmitBtn").textContent = "Güncelle";
    if ($("calFormCancelBtn")) $("calFormCancelBtn").classList.remove("is-hidden");
    $("calItemTitle")?.focus();
  },

  bindForm() {
    const onDateOrTimePick = () => this.enforceValidDateTime({ notify: true });
    ["calItemDate", "calItemTime"].forEach((id) => {
      const el = $(id);
      if (!el || el.dataset.pastGuardBound === "1") return;
      el.dataset.pastGuardBound = "1";
      el.addEventListener("change", onDateOrTimePick);
      el.addEventListener("input", onDateOrTimePick);
    });

    $("calItemForm")?.addEventListener("submit", (e) => {
      e.preventDefault();
      let title = $("calItemTitle")?.value.trim() || "";
      if (!title) return Toast.show("Lütfen bir başlık girin");
      let content = $("calItemContent")?.value.trim() || "";

      const dtTitle = DateTimeParser.extract(title);
      const dtContent = DateTimeParser.extract(content);

      const date = $("calItemDate")?.value || dtTitle.date || dtContent.date || this.selectedDate;
      const time = $("calItemTime")?.value || dtTitle.time || dtContent.time || "";

      if (dtTitle.date || dtTitle.time) title = dtTitle.cleanText;
      if (dtContent.date || dtContent.time) content = dtContent.cleanText;

      const nowCheck = new Date();
      const todayCheck = DateUtils.toLocalDateStr(nowCheck);
      const nowTimeCheck = `${DateUtils.pad(nowCheck.getHours())}:${DateUtils.pad(nowCheck.getMinutes())}`;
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
        type: $("calItemType")?.value || "event",
        title,
        content,
        date,
        time,
        durationMin,
        tags: parseTags($("calItemTags")?.value || ""),
        priority,
      };

      if (this.editingId) {
        DataStore.updateItem(this.editingId, payload);
        Toast.show("Takvim kaydı güncellendi");
      } else {
        DataStore.createItem(payload);
        Toast.show("Takvime eklendi");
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

  renderGrid() {
    const grid = $("calendarGrid");
    if (!grid) return;
    this.updateHeaderLabel();

    const map = new Map();
    DataStore.getAllItems().forEach((item) => {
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
      const holiday = typeof HolidayEngine !== "undefined" ? HolidayEngine.getHolidayForDate(str) : null;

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

      // GPU-composited hover glow layer
      const hoverGlow = document.createElement("span");
      hoverGlow.className = "cal-hover-glow";
      hoverGlow.setAttribute("aria-hidden", "true");
      cell.appendChild(hoverGlow);

      const top = document.createElement("div");
      top.className = "cal-day-top";
      const numGroup = document.createElement("span");
      numGroup.className = "cal-day-num-group";
      const num = document.createElement("span");
      num.className = "cal-day-num";
      num.textContent = String(dt.getDate());
      numGroup.appendChild(num);
      if (str === today) {
        const pulseDot = document.createElement("span");
        pulseDot.className = "cal-today-dot";
        pulseDot.title = "Bugün";
        pulseDot.setAttribute("aria-hidden", "true");
        // Preserve pulse animation phase across re-renders
        const pulsePhaseSec = ((performance.now() % 2400) / 1000).toFixed(3);
        pulseDot.style.animationDelay = `-${pulsePhaseSec}s`;
        numGroup.appendChild(pulseDot);
      }
      top.appendChild(numGroup);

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
          const shortWord = TextUtils.extractShortLabel(it);
          pill.className =
            `cal-pill ${it.type === "event" ? "cal-pill-event" : "cal-pill-note"}` +
            (it.completed ? " is-completed" : "") +
            (!it.completed && prio > 0 ? ` is-prio-${prio}` : "") +
            (timeStateClass ? ` ${timeStateClass}` : "");
          const isPassedGrid = DateUtils.getTimeState(it, nowForGrid).state === "passed";
          const prioTxt = prio === 3 ? " • Kritik" : prio === 2 ? " • Orta" : prio === 1 ? " • Düşük" : "";
          pill.title = it.time
            ? `${it.time}${isPassedGrid ? " (Süresi Geçti)" : ""} • ${it.title}${prioTxt}`
            : `${it.title}${prioTxt}`;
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
          const exPrioTxt = exPrio === 3 ? " • Kritik" : exPrio === 2 ? " • Orta" : exPrio === 1 ? " • Düşük" : "";
          exPill.title = `${ex.type}: ${ex.course}${exPrioTxt}`;
          const dotHtml = exPrio > 0 ? `<span class="cal-pill-prio-dot prio-${exPrio}" aria-hidden="true"></span>` : "";
          exPill.innerHTML = `${dotHtml}<span class="cal-pill-label">${escapeHtml(ex.type || "Sınav")}: ${escapeHtml(ex.course)}</span>`;
          wrap.appendChild(exPill);
          shownSpecial += 1;
        });

        const maxTotalPills = 3;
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
        cell.classList.add("is-selected");
        this.selectedDate = str;
        this.resetForm();
        this.renderDetail();
        this.refreshSmartSchedule();
        if (window.innerWidth <= 768) this.renderMobileUpcoming();
      });
      gridFrag.appendChild(cell);
    }
    grid.innerHTML = "";
    grid.appendChild(gridFrag);
  },

  renderDetail() {
    const listEl = $("calDayItemsList");
    const formEl = $("calItemForm");
    if (!listEl) return;

    const todayStr = DateUtils.toLocalDateStr();
    const isPastDay = this.selectedDate < todayStr;
    const isTodaySelected = this.selectedDate === todayStr;
    const dateLabelEl = $("calSelectedDateLabel");
    if (dateLabelEl) dateLabelEl.textContent = DateUtils.formatLongTurkish(this.selectedDate);
    this.updateHeaderLabel();
    const eyebrowEl = document.querySelector("#dayDetailPanel .detail-eyebrow");
    if (eyebrowEl) {
      eyebrowEl.innerHTML = isTodaySelected
        ? `Seçili Gün <span class="detail-today-badge">Bugün</span>`
        : "Seçili Gün";
    }
    if (!this.editingId && $("calItemDate")) $("calItemDate").value = this.selectedDate;

    let readonlyNote = $("calReadonlyNotice");
    if (formEl) {
      formEl.classList.toggle("is-hidden", isPastDay);
      if (isPastDay && !readonlyNote) {
        readonlyNote = document.createElement("div");
        readonlyNote.id = "calReadonlyNotice";
        readonlyNote.className = "cal-readonly-notice";
        readonlyNote.textContent = "Geçmiş tarihler salt okunur görüntülenir.";
        formEl.insertAdjacentElement("afterend", readonlyNote);
      }
      if (readonlyNote) readonlyNote.classList.toggle("is-hidden", !isPastDay);
    }

    const items = DataStore.getItemsByDate(this.selectedDate);
    const countEl = $("calDayItemCount");
    if (countEl) countEl.textContent = `${items.length} kayıt`;

    const calSettings = DataStore.getUserSettings();
    const calRole = calSettings?.role || "student";
    const calConfig = calSettings?.roleConfig || {};

    const holiday = typeof HolidayEngine !== "undefined" ? HolidayEngine.getHolidayForDate(this.selectedDate) : null;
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
        return `<div class="cal-exam-banner${exPrio === 3 ? " is-critical-banner" : ""}"><span class="card-dot ${exPrio === 3 ? "dot-danger" : "dot-accent"}"></span><span class="cal-banner-text"><strong>Sınav:</strong> ${escapeHtml(ex.type)} — ${escapeHtml(ex.course)}${ex.time ? ` • ${escapeHtml(ex.time)}` : ""}</span>${exBadge}</div>`;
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

      meta.appendChild(createCompleteButton(item));

      const typePill = document.createElement("span");
      typePill.className = `type-pill ${item.type === "event" ? "type-pill-event" : "type-pill-note"}`;
      typePill.textContent = item.type === "event" ? "Etkinlik" : "Not";
      const timeInfoDetail = DateUtils.getTimeState(item, nowDetail);
      const timePill = document.createElement("span");
      timePill.className = `time-pill${item.time ? "" : " is-allday"}${timeStateClass ? ` ${timeStateClass}` : ""}`;
      if (item.time && item.durationMin && item.durationMin !== 60) {
        const hrs = Math.floor(item.durationMin / 60);
        const rem = item.durationMin % 60;
        const durLbl = hrs ? (rem ? `${hrs} sa ${rem} dk` : `${hrs} sa`) : `${rem} dk`;
        timePill.textContent = `${item.time} • ${durLbl}`;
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
        !isPastDay ? () => this.loadForEdit(item.id) : null,
        () => {
          if (this.editingId === item.id) this.resetForm();
          DataStore.deleteItem(item.id);
          Toast.show("Kayıt silindi");
        }
      );
      const editBtn = actions.querySelector(".icon-action-btn:not(.is-danger)");
      if (editBtn && isPastDay) editBtn.style.display = "none";
      top.appendChild(actions);

      const title = document.createElement("h4");
      title.className = "day-item-title";
      title.textContent = item.title;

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

    const entries = DataStore.getAllItems()
      .filter((it) => it.date && !it.completed && !DateUtils.isTimePassed(it, now))
      .map((it) => ({
        kind: it.type === "event" ? "event" : "note",
        title: it.title,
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

    listEl.innerHTML = "";
    listEl.appendChild(frag);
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
        <button type="button" class="cal-mode-btn is-active" data-cal-mode="month" role="tab" aria-selected="true">Aylık</button>
        <button type="button" class="cal-mode-btn" data-cal-mode="timeline" role="tab" aria-selected="false">Günlük Akış</button>
      `;
      calTodayBtn.insertAdjacentElement("beforebegin", sw);
      sw.querySelectorAll("[data-cal-mode]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const m = btn.dataset.calMode;
          if (!m || m === this.viewMode) return;
          this.viewMode = m;
          sw.querySelectorAll("[data-cal-mode]").forEach((b) => {
            const act = b.dataset.calMode === m;
            b.classList.toggle("is-active", act);
            b.setAttribute("aria-selected", String(act));
          });
          if (m === "timeline") {
            const localSched = this.computeLocalDaySchedule(this.selectedDate);
            this._lastScheduleData = localSched;
            this.syncCalendarModeUi();
            this.renderTimeline(localSched);
            this.renderConflictBanner(localSched);
            this.refreshSmartSchedule();
          } else {
            this.syncCalendarModeUi();
            if (this._gridDirty) {
              this.renderGrid();
              this._gridDirty = false;
            }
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
          const res = await fetch("/api/schedule/auto-slot", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ durationMin, date, priority, excludeId: this.editingId || "" }),
          });
          const data = await res.json();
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
    const labelEl = $("calMonthLabel");
    const prevBtn = $("calPrevBtn");
    const nextBtn = $("calNextBtn");
    const isTl = this.viewMode === "timeline";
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
    const grid = $("calendarGrid");
    const weekdays = grid?.previousElementSibling;
    const timeline = $("calTimelinePane");
    const legend = document.querySelector("#view-calendar .calendar-legend");
    const isTl = this.viewMode === "timeline";
    if (grid) grid.classList.toggle("is-hidden", isTl);
    if (weekdays && weekdays.classList.contains("calendar-weekdays")) {
      weekdays.classList.toggle("is-hidden", isTl);
    }
    if (legend) legend.classList.toggle("is-hidden", isTl);
    if (timeline) timeline.classList.toggle("is-hidden", !isTl);
    this.updateHeaderLabel();
    if (typeof AmbientAiManager !== "undefined") AmbientAiManager.renderCalendarBar();
  },

  computeLocalDaySchedule(dateStr) {
    const dNorm = dateStr || DateUtils.toLocalDateStr();
    const dayItems = DataStore.getItemsByDate(dNorm);
    const now = new Date();
    const todayStr = DateUtils.toLocalDateStr(now);
    const isPastDay = dNorm < todayStr;
    const isToday = dNorm === todayStr;
    const nowMin = now.getHours() * 60 + now.getMinutes();

    const toMin = (t) => {
      if (!t || !/^\d{2}:\d{2}$/.test(t)) return null;
      const [h, m] = t.split(":").map(Number);
      return h * 60 + m;
    };
    const fmtMin = (m) => {
      const c = Math.max(0, Math.min(23 * 60 + 59, Math.round(m)));
      return `${DateUtils.pad(Math.floor(c / 60))}:${DateUtils.pad(c % 60)}`;
    };

    const timedBlocks = [];
    const allDayItems = [];
    dayItems.forEach((it) => {
      const sm = toMin(it.time);
      if (sm === null) {
        allDayItems.push(it);
        return;
      }
      const dur = Math.max(15, Math.min(960, Number(it.durationMin) || 60));
      const em = Math.min(24 * 60, sm + dur);
      timedBlocks.push({
        id: it.id,
        title: it.title,
        shortLabel: it.shortLabel || "",
        type: it.type || "event",
        date: dNorm,
        time: fmtMin(sm),
        endTime: fmtMin(em),
        startMin: sm,
        endMin: em,
        durationMin: dur,
        priority: Number(it.priority) || 0,
        completed: Boolean(it.completed),
        tags: Array.isArray(it.tags) ? it.tags : [],
        conflict: false,
        duplicate: false,
      });
    });

    timedBlocks.sort((a, b) => (a.startMin - b.startMin) || (b.priority - a.priority) || a.title.localeCompare(b.title));

    const activeBlocks = timedBlocks.filter((b) => !b.completed);
    const conflicts = [];
    const duplicates = [];
    for (let i = 0; i < activeBlocks.length; i++) {
      for (let j = i + 1; j < activeBlocks.length; j++) {
        const a = activeBlocks[i];
        const b = activeBlocks[j];
        if (a.startMin < b.endMin && b.startMin < a.endMin) {
          const sameName = DateTimeParser.normalize(a.title) === DateTimeParser.normalize(b.title);
          if (sameName && Math.abs(a.startMin - b.startMin) <= 30) {
            a.duplicate = true;
            b.duplicate = true;
            duplicates.push({ aId: a.id, bId: b.id, aTitle: a.title, bTitle: b.title, time: a.time });
          } else {
            a.conflict = true;
            b.conflict = true;
            conflicts.push({
              aId: a.id, bId: b.id, aTitle: a.title, bTitle: b.title,
              aTime: a.time, bTime: b.time,
              overlapStart: fmtMin(Math.max(a.startMin, b.startMin)),
              overlapEnd: fmtMin(Math.min(a.endMin, b.endMin)),
            });
          }
        }
      }
    }

    const clientCtx = this.getClientDayContext(dNorm);
    const examBusy = this._collectExamsInRange(dNorm, dNorm);
    const examWeek = this.getExamWeekContext(dNorm);
    const shiftBusy = clientCtx.shifts;
    const leaveBusy = clientCtx.leaves;
    const activeAllDay = allDayItems.filter((it) => !it.completed);

    const freeSlots = [];
    if (!isPastDay) {
      let dayStart = 0;
      const dayEnd = 24 * 60;
      if (isToday) {
        dayStart = Math.min(dayEnd, Math.ceil((nowMin + 15) / 15) * 15);
      }
      const busy = activeBlocks.map((b) => [b.startMin, b.endMin]).sort((x, y) => x[0] - y[0]);
      const merged = [];
      busy.forEach(([s, e]) => {
        if (!merged.length || s > merged[merged.length - 1][1]) merged.push([s, e]);
        else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], e);
      });
      let cursor = dayStart;
      merged.forEach(([s, e]) => {
        if (s > cursor && (s - cursor) >= 30) {
          freeSlots.push({ startMin: cursor, endMin: Math.min(s, dayEnd), start: fmtMin(cursor), end: fmtMin(Math.min(s, dayEnd)), durationMin: Math.min(s, dayEnd) - cursor });
        }
        if (e > cursor) cursor = e;
      });
      if (cursor < dayEnd && (dayEnd - cursor) >= 30) {
        freeSlots.push({ startMin: cursor, endMin: dayEnd, start: fmtMin(cursor), end: fmtMin(dayEnd), durationMin: dayEnd - cursor });
      }
    }

    const fixedHolidays = {
      "01-01": "Yılbaşı",
      "04-23": "23 Nisan Ulusal Egemenlik ve Çocuk Bayramı",
      "05-01": "Emek ve Dayanışma Günü",
      "05-19": "19 Mayıs Atatürk'ü Anma, Gençlik ve Spor Bayramı",
      "07-15": "Demokrasi ve Millî Birlik Günü",
      "08-30": "30 Ağustos Zafer Bayramı",
      "10-29": "29 Ekim Cumhuriyet Bayramı",
    };
    const mmDd = dNorm.slice(5, 10);
    const restKeywords = ["tatil", "yilbasi", "bayram", "izin", "dinlen", "mola", "gezi", "seyahat", "dogum gun"];
    const restAllDay = activeAllDay.find((it) => {
      const f = DateTimeParser.normalize(it.title || "");
      return restKeywords.some((k) => f.includes(k)) || (it.tags || []).some((t) => ["tatil", "dinlenme", "mola", "seyahat"].includes(t));
    });
    const holidayLabel = (clientCtx.holiday && clientCtx.holiday.name) || fixedHolidays[mmDd] || (restAllDay ? restAllDay.title : "");
    const isNewYear = mmDd === "01-01" || DateTimeParser.normalize(holidayLabel).includes("yilbasi");

    let dayInsight = "";
    if (isPastDay) {
      const doneCnt = timedBlocks.filter((b) => b.completed).length;
      if (timedBlocks.length) {
        dayInsight = doneCnt === timedBlocks.length
          ? `Bu gündeki ${timedBlocks.length} planın tamamını halletmişsin, eline sağlık.`
          : `Bu günde ${timedBlocks.length} plandan ${doneCnt} tanesi tamamlanmış görünüyor.`;
      } else if (examBusy.length) {
        const exLbl = examBusy.slice(0, 2).map((e) => `${e.type} (${e.course})`).join(", ");
        dayInsight = `Bu günde ${exLbl} sınavın vardı.`;
      } else if (holidayLabel) {
        dayInsight = `${holidayLabel} günüydü.`;
      } else {
        dayInsight = "Bu geçmiş günde planlanmış bir şey görünmüyor.";
      }
    } else if (conflicts.length) {
      const c0 = conflicts[0];
      dayInsight = `${c0.overlapStart} civarında '${c0.aTitle}' ile '${c0.bTitle}' üst üste biniyor; istersen birini başka bir saate alalım.`;
    } else if (duplicates.length) {
      const d0 = duplicates[0];
      dayInsight = `${d0.time} saatinde '${d0.aTitle}' iki kez görünüyor; fazlalığı silebilirsin.`;
    } else if (examBusy.length) {
      const exLbl = examBusy.slice(0, 2).map((e) => {
        const tl = (e.type || "Sınav").toLocaleLowerCase("tr-TR");
        return (tl === "final" || tl === "vize") ? `${e.course} ${tl}i` : `${e.type} (${e.course})`;
      }).join(", ");
      if (examWeek && examWeek.phase === "start") {
        dayInsight = `${examWeek.label} başlangıcı — bugün ${exLbl} var, bu hafta toplam ${examWeek.total} sınav seni bekliyor; temponu dengeli tut.`;
      } else if (examWeek && examWeek.phase === "end") {
        dayInsight = `${examWeek.label} son günü — bugün ${exLbl} de bitince güzel bir dinlenmeyi hak ediyorsun.`;
      } else if (examWeek && examWeek.phase === "active") {
        dayInsight = `${examWeek.label} devam ediyor (${examWeek.dayIndex}/${examWeek.total}) — bugün ${exLbl} var; çıkışta kısa bir mola verip yarına hazırlanabilirsin.`;
      } else {
        dayInsight = activeBlocks.length
          ? `Bugün ${exLbl} yanında birkaç planın daha var; sınav öncesinde kendine sakin bir nefes payı bırak.`
          : `Bugün ${exLbl} var; kendini yormadan kısa bir gözden geçirmenin ardından dinlenmen iyi gelir.`;
      }
    } else if (examWeek && examWeek.phase === "eve" && !holidayLabel) {
      dayInsight = `Yarın ${examWeek.label.toLocaleLowerCase("tr-TR")} başlıyor (${examWeek.total} sınav); bugün kendini yormadan hafif bir tekrar yapıp erken dinlenmen iyi gelir.`;
    } else if (examWeek && examWeek.phase === "gap" && !holidayLabel) {
      const nx = examWeek.nextExam;
      dayInsight = nx
        ? `${examWeek.label} ara günü — sıradaki sınavın (${DateUtils.formatFriendlyTurkish(nx.date)} ${nx.course}) için sakin bir tekrar yapıp dinlenebilirsin.`
        : `${examWeek.label} ara günü — bugün hem dinlenip hem hafifçe toparlanabilirsin.`;
    } else if (holidayLabel && !activeBlocks.length) {
      dayInsight = isNewYear
        ? "Yılbaşı tatili — bugün işleri bir kenara bırakıp yeni yıla keyifle dinlenerek başlayabilirsin."
        : `${holidayLabel} — bugün kendini yormadan dinlenmenin ve günün tadını çıkarabilirsin.`;
    } else if (holidayLabel && activeBlocks.length) {
      dayInsight = `${holidayLabel} günü, yanında ${activeBlocks.length} planın var; araya bolca dinlenme zamanı bırakmayı unutma.`;
    } else if (shiftBusy.length && !activeBlocks.length) {
      dayInsight = `Bugün çalışma vardiyan var (${shiftBusy[0].label}); kişisel işlerini mesai dışına bırakman daha rahat olur.`;
    } else if (leaveBusy.length && !activeBlocks.length) {
      dayInsight = `Bugün izinlisin (${leaveBusy[0].title}); keyifle dinlenebilir ya da kendine vakit ayırabilirsin.`;
    } else if (activeAllDay.length && !activeBlocks.length) {
      dayInsight = activeAllDay.length === 1
        ? `Bugün aklında tutman gereken '${activeAllDay[0].title}' var; günün geri kalanı şimdilik serbest.`
        : `Bugün '${activeAllDay[0].title}' dahil ${activeAllDay.length} gün boyu hatırlatman var; saatlerin ise serbest.`;
    } else if (!activeBlocks.length) {
      if (isToday) {
        const hNow = now.getHours();
        if (hNow >= 22 || hNow < 5) dayInsight = "Günün sonuna geldik; artık dinlenip yarın için enerji toplayabilirsin.";
        else if (hNow >= 18) dayInsight = "Akşamın geri kalanı tamamen sana ait; dinlenebilir ya da küçük bir işini aradan çıkarabilirsin.";
        else dayInsight = "Bugün için planlanmış bir şey yok; günü dilediğin gibi sakin geçirebilirsin.";
      } else {
        dayInsight = "Bu gün şimdilik tamamen boş; dilediğin gibi şekillendirebilir ya da kendine ayırabilirsin.";
      }
    } else {
      const upcoming = activeBlocks.filter((b) => !isToday || b.startMin >= nowMin);
      if (upcoming.length) {
        const nxt = upcoming[0];
        const nxtH = Math.floor(nxt.startMin / 60);
        const partWord = nxtH < 12 ? "Sabah" : (nxtH < 18 ? "Öğleden sonra" : "Akşam");
        if (upcoming.length === 1) {
          dayInsight = `${partWord} ${nxt.time}'te '${nxt.title}' var; günün geri kalanı oldukça sakin görünüyor.`;
        } else if (upcoming.length <= 3) {
          dayInsight = `Önünde ${nxt.time}'te '${nxt.title}' ile başlayan ${upcoming.length} plan var; tempon gayet dengeli.`;
        } else {
          dayInsight = `${nxt.time}'te '${nxt.title}' ile başlayan yoğun bir gün seni bekliyor; aralarda kısa molalar vermeyi unutma.`;
        }
      } else {
        dayInsight = "Bugünkü planlarının vakti geçti; bitirdiklerini işaretleyip günü huzurla kapatabilirsin.";
      }
    }

    return {
      ok: true,
      _local: true,
      date: dNorm,
      isPast: isPastDay,
      blocks: timedBlocks,
      allDayItems,
      conflicts,
      duplicates,
      freeSlots,
      examBusy,
      examWeek,
      shiftBusy,
      leaveBusy,
      dayInsight,
    };
  },

  _extractExamFromItem(it) {
    if (!it || it.completed || !it.date) return null;
    const title = String(it.title || "").trim();
    const folded = DateTimeParser.normalize(title);
    if (!folded || /\b(calis|hazirlik|tekrar|ozet|plan|not)\w*/.test(folded)) return null;
    const isExamWord = /\b(vize|final|sinav|quiz|butunleme)\w*/.test(folded);
    const hasExamTag = Array.isArray(it.tags) && it.tags.some((t) => DateTimeParser.normalize(t) === "sinav");
    if (!isExamWord && !hasExamTag) return null;
    const exType = folded.includes("final") ? "Final" : (folded.includes("vize") ? "Vize" : "Sınav");
    const cleanCourse = title
      .replace(/\b(vize\w*|final\w*|sınav\w*|sinav\w*|quiz\w*|bütünleme\w*|butunleme\w*)\b/gi, "")
      .replace(/[\s:\-–—]+/g, " ")
      .trim() || title;
    return {
      date: it.date,
      type: exType,
      course: cleanCourse.slice(0, 42),
      time: it.time || "",
      priority: Number(it.priority) || 0,
      source: "item",
      itemId: it.id,
    };
  },

  _collectExamsInRange(startStr, endStr) {
    const found = [];
    const seen = new Set();
    const settings = DataStore.getUserSettings() || {};
    const cfg = settings.roleConfig || {};
    const stemOf = (txt) => {
      const w = DateTimeParser.normalize(txt).split(/[^a-z0-9]+/).filter((x) => x.length >= 3).sort();
      return w.length ? (w[0].length >= 5 ? w[0].slice(0, 5) : w[0]) : DateTimeParser.normalize(txt).slice(0, 8);
    };

    if ((settings.role || "student") === "student" && Array.isArray(cfg.exams)) {
      cfg.exams.forEach((ex) => {
        if (!ex || typeof ex !== "object") return;
        const s = ex.startDate || ex.date || "";
        const e = ex.endDate || s;
        if (!s || e < startStr || s > endStr) return;
        const dtS = DateUtils.parseLocalDate(s < startStr ? startStr : s);
        const dtE = DateUtils.parseLocalDate(e > endStr ? endStr : e);
        if (!dtS || !dtE) return;
        const course = String(ex.course || "Sınav").trim();
        const keyStem = stemOf(course);
        for (let cur = new Date(dtS); cur <= dtE; cur = DateUtils.addDays(cur, 1)) {
          const ds = DateUtils.toLocalDateStr(cur);
          const k = `${ds}|${keyStem}`;
          if (!seen.has(k)) {
            seen.add(k);
            found.push({
              date: ds,
              type: String(ex.type || "Sınav").trim(),
              course,
              time: ex.time || "",
              priority: Number(ex.priority) || 0,
              source: "settings",
            });
          }
        }
      });
    }

    DataStore.getAllItems().forEach((it) => {
      if (!it.date || it.date < startStr || it.date > endStr) return;
      const parsed = this._extractExamFromItem(it);
      if (!parsed) return;
      const k = `${parsed.date}|${stemOf(parsed.course)}`;
      if (!seen.has(k)) {
        seen.add(k);
        found.push(parsed);
      }
    });

    found.sort((a, b) => a.date.localeCompare(b.date) || (a.time || "99:99").localeCompare(b.time || "99:99") || a.course.localeCompare(b.course));
    return found;
  },

  _classifyExamWeekLabel(list) {
    const finals = list.filter((e) => DateTimeParser.normalize(e.type).includes("final")).length;
    const midterms = list.filter((e) => DateTimeParser.normalize(e.type).includes("vize")).length;
    if (finals > 0 && finals >= midterms) return "Final Haftası";
    if (midterms > 0) return "Vize Haftası";
    return "Sınav Haftası";
  },

  getExamWeekContext(dateStr) {
    const dt = DateUtils.parseLocalDate(dateStr);
    if (!dt) return null;
    const monOffset = (dt.getDay() + 6) % 7;
    const mon = DateUtils.addDays(dt, -monOffset);
    const sun = DateUtils.addDays(mon, 6);
    const weekExams = this._collectExamsInRange(DateUtils.toLocalDateStr(mon), DateUtils.toLocalDateStr(sun));

    if (weekExams.length >= 2) {
      const label = this._classifyExamWeekLabel(weekExams);
      const firstDate = weekExams[0].date;
      const lastDate = weekExams[weekExams.length - 1].date;
      const dayExams = weekExams.filter((e) => e.date === dateStr);
      const dayIndex = weekExams.filter((e) => e.date <= dateStr).length;
      const prevDayOfFirst = DateUtils.toLocalDateStr(DateUtils.addDays(DateUtils.parseLocalDate(firstDate), -1));

      let phase = "";
      if (dateStr === firstDate) phase = "start";
      else if (dateStr === lastDate) phase = "end";
      else if (dayExams.length) phase = "active";
      else if (dateStr > firstDate && dateStr < lastDate) phase = "gap";
      else if (dateStr === prevDayOfFirst) phase = "eve";
      else return null;

      return {
        label,
        phase,
        total: weekExams.length,
        dayIndex,
        firstDate,
        lastDate,
        dayExams,
        nextExam: weekExams.find((e) => e.date > dateStr) || null,
      };
    }

    const tomorrow = DateUtils.addDays(dt, 1);
    if (tomorrow.getDay() === 1) {
      const nextExams = this._collectExamsInRange(DateUtils.toLocalDateStr(tomorrow), DateUtils.toLocalDateStr(DateUtils.addDays(tomorrow, 6)));
      const tomStr = DateUtils.toLocalDateStr(tomorrow);
      if (nextExams.length >= 2 && nextExams[0].date === tomStr) {
        return {
          label: this._classifyExamWeekLabel(nextExams),
          phase: "eve",
          total: nextExams.length,
          dayIndex: 0,
          firstDate: tomStr,
          lastDate: nextExams[nextExams.length - 1].date,
          dayExams: [],
          nextExam: nextExams[0],
        };
      }
    }
    return null;
  },

  _scheduleSignature(data) {
    if (!data) return "";
    const bSig = (data.blocks || []).map((b) => `${b.id}:${b.time}:${b.durationMin}:${b.priority}:${b.completed ? 1 : 0}:${b.conflict ? 1 : 0}:${b.duplicate ? 1 : 0}`).join(",");
    return `${data.date}|${bSig}|${(data.conflicts || []).length}|${(data.duplicates || []).length}|${data.dayInsight || ""}`;
  },

  async refreshSmartSchedule(forceRedraw = false) {
    const targetDate = this.selectedDate;
    const reqId = ++this._scheduleReqId;
    try {
      await DataStore.whenWritesSettled();
      if (reqId !== this._scheduleReqId || targetDate !== this.selectedDate) return;
      const res = await fetch(`/api/schedule/day?date=${encodeURIComponent(targetDate)}`);
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !data.ok || reqId !== this._scheduleReqId || targetDate !== this.selectedDate) return;
      const prevSig = this._scheduleSignature(this._lastScheduleData);
      const nextSig = this._scheduleSignature(data);
      this._lastScheduleData = data;
      if (!forceRedraw && prevSig === nextSig) return;
      this.renderConflictBanner(data);
      if (this.viewMode === "timeline") {
        this.renderTimeline(data);
      }
      if (typeof AmbientAiManager !== "undefined") AmbientAiManager.renderCalendarBar();
    } catch (_) {}
  },

  renderConflictBanner(data) {
    const listEl = $("calDayItemsList");
    if (!listEl) return;
    let banner = $("calConflictBanner");
    const cCount = (data.conflicts || []).length;
    const dCount = (data.duplicates || []).length;

    if (!cCount && !dCount) {
      if (banner) banner.remove();
      return;
    }

    if (!banner) {
      banner = document.createElement("div");
      banner.id = "calConflictBanner";
      banner.className = "cal-conflict-banner";
      listEl.insertAdjacentElement("beforebegin", banner);
    }

    const parts = [];
    if (cCount) parts.push(`${cCount} saat çakışması`);
    if (dCount) parts.push(`${dCount} tekrar eden kayıt`);

    banner.innerHTML = `
      <div class="cal-conflict-info">
        <strong class="ui-inline-row">${AURORA_ICONS.alert}<span>${escapeHtml(parts.join(" • "))} tespit edildi</span></strong>
        <small>Akıllı planlayıcı çakışan kayıtları en yakın boş saate kaydırabilir.</small>
      </div>
      ${cCount ? `<button type="button" class="btn-soft cal-resolve-btn" id="calResolveConflictsBtn">${AURORA_ICONS.sparkle}<span>Çakışmaları Çöz</span></button>` : ""}
    `;

    $("calResolveConflictsBtn")?.addEventListener("click", async () => {
      const btn = $("calResolveConflictsBtn");
      if (!btn || btn.disabled) return;
      btn.disabled = true;
      btn.textContent = "Çözülüyor...";
      try {
        const res = await fetch("/api/schedule/resolve-conflicts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: this.selectedDate }),
        });
        const r = await res.json();
        const props = Array.isArray(r?.proposals) ? r.proposals : [];
        if (!props.length) {
          Toast.show("Çözülecek çakışma kalmadı");
          return;
        }
        props.forEach((p) => {
          DataStore.updateItem(p.itemId, { date: p.toDate, time: p.toTime });
        });
        Toast.show(`${props.length} çakışan kayıt en uygun boş saate taşındı`);
      } catch (_) {
        Toast.show("Çakışmalar çözülemedi");
      } finally {
        btn.disabled = false;
      }
    });
  },

  getClientDayContext(dateStr) {
    const settings = DataStore.getUserSettings() || {};
    const role = settings.role || "student";
    const cfg = settings.roleConfig || {};
    const exams = [];
    if (role === "student" && Array.isArray(cfg.exams)) {
      cfg.exams.forEach((ex) => {
        const s = ex.startDate || ex.date;
        const e = ex.endDate || s;
        if (s && dateStr >= s && dateStr <= e) {
          exams.push({
            course: ex.course || "Sınav",
            type: ex.type || "Sınav",
            time: ex.time || "",
            priority: Number(ex.priority) || 0,
          });
        }
      });
    }
    const shifts = [];
    const leaves = [];
    if (role === "employee" && cfg.shiftMode === "shift") {
      if (Array.isArray(cfg.shiftOffDates)) {
        cfg.shiftOffDates.forEach((so) => {
          if (so.date === dateStr) {
            if (so.type === "work") shifts.push({ label: so.label || "Çalışma Vardiyası" });
            else leaves.push({ title: so.label || "Vardiya İzni" });
          }
        });
      }
      if (Array.isArray(cfg.leaveDates)) {
        cfg.leaveDates.forEach((lv) => {
          const s = lv.startDate || lv.date;
          const e = lv.endDate || s;
          if (s && dateStr >= s && dateStr <= e) {
            leaves.push({ title: lv.title || "Planlı İzin" });
          }
        });
      }
    }
    const holiday = typeof HolidayEngine !== "undefined" ? HolidayEngine.getHolidayForDate(dateStr) : null;
    return { exams, shifts, leaves, holiday };
  },

  _isHourSelectable(hour) {
    const now = new Date();
    const todayStr = DateUtils.toLocalDateStr(now);
    if (this.selectedDate < todayStr) return false;
    if (this.selectedDate > todayStr) return true;
    const nowMin = now.getHours() * 60 + now.getMinutes();
    return hour * 60 > nowMin;
  },

  clearTimelineSelection() {
    this._tlSelection = null;
    this._tlDragState = null;
    $("calTlSelectionBand")?.remove();
    const track = $("calTlTrack");
    if (track) {
      track.querySelectorAll(".cal-tl-hour-hit.is-in-selection").forEach((el) => el.classList.remove("is-in-selection"));
    }
  },

  applyTimelineSelection(startHour, endHour, { focusTitle = false, silent = false } = {}) {
    const START_HOUR = this._tlStartHour ?? 0;
    const END_HOUR = this._tlEndHour ?? 24;
    let s = Math.max(START_HOUR, Math.min(END_HOUR - 1, Math.min(startHour, endHour)));
    let e = Math.max(START_HOUR, Math.min(END_HOUR - 1, Math.max(startHour, endHour)));

    // Clamp range start above current clock if today
    while (s <= e && !this._isHourSelectable(s)) s += 1;
    if (s > e) {
      this.clearTimelineSelection();
      if (!silent) Toast.show("Geçmiş saatler seçilemez");
      return;
    }

    // Cap single event duration at 16 hours (960 min)
    if (e - s + 1 > 16) e = s + 15;

    this._tlSelection = { date: this.selectedDate, startHour: s, endHour: e };
    const startStr = `${String(s).padStart(2, "0")}:00`;
    const endHourDisp = e + 1;
    const endStr = `${String(endHourDisp).padStart(2, "0")}:00`;
    const hoursCount = endHourDisp - s;
    const durMin = hoursCount * 60;

    if ($("calItemDate")) {
      $("calItemDate").value = this.selectedDate;
      this.syncPickerDisplay($("calItemDate"));
    }
    if ($("calItemTime")) {
      $("calItemTime").value = startStr;
      this.syncPickerDisplay($("calItemTime"));
    }
    this.setDurationUi(durMin);
    this.renderTimelineSelectionOverlay();

    if (focusTitle) $("calItemTitle")?.focus();
    if (!silent) {
      Toast.show(
        hoursCount > 1
          ? `${startStr}–${endStr} (${hoursCount} saat) seçildi`
          : `${startStr} saati seçildi`
      );
    }
  },

  renderTimelineSelectionOverlay() {
    const track = $("calTlTrack");
    if (!track) return;
    $("calTlSelectionBand")?.remove();
    track.querySelectorAll(".cal-tl-hour-hit.is-in-selection").forEach((el) => el.classList.remove("is-in-selection"));

    const sel = this._tlSelection;
    if (!sel || sel.date !== this.selectedDate) return;

    const START_HOUR = this._tlStartHour ?? 0;
    const END_HOUR = this._tlEndHour ?? 24;
    const ROW_H = 52;
    const hoursCount = sel.endHour - sel.startHour + 1;
    const startStr = `${String(sel.startHour).padStart(2, "0")}:00`;
    const endStr = `${String(sel.endHour + 1).padStart(2, "0")}:00`;

    track.querySelectorAll(".cal-tl-hour-hit[data-hour]").forEach((el) => {
      const h = Number(el.dataset.hour);
      if (h >= sel.startHour && h <= sel.endHour) el.classList.add("is-in-selection");
    });

    const band = document.createElement("div");
    band.id = "calTlSelectionBand";
    band.className = "cal-tl-selection-band";
    band.style.top = `${(sel.startHour - START_HOUR) * ROW_H + 2}px`;
    band.style.height = `${Math.max(44, hoursCount * ROW_H - 4)}px`;
    band.innerHTML = `
      <div class="cal-tl-sel-head">
        <span class="cal-tl-sel-label">${startStr}–${endStr} • ${hoursCount} sa</span>
        <div class="cal-tl-sel-controls">
          <button type="button" class="cal-tl-sel-btn" data-sel-op="shrink" title="1 saat azalt" ${hoursCount <= 1 ? "disabled" : ""}>−</button>
          <button type="button" class="cal-tl-sel-btn" data-sel-op="expand" title="1 saat uzat" ${sel.endHour + 1 >= END_HOUR || hoursCount >= 16 ? "disabled" : ""}>+</button>
          <button type="button" class="cal-tl-sel-btn" data-sel-op="clear" title="Seçimi temizle">${ICON_CLOSE}</button>
        </div>
      </div>
    `;

    band.addEventListener("pointerdown", (e) => e.stopPropagation());
    band.querySelector('[data-sel-op="shrink"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (sel.endHour > sel.startHour) {
        this.applyTimelineSelection(sel.startHour, sel.endHour - 1, { silent: false });
      }
    });
    band.querySelector('[data-sel-op="expand"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      if (sel.endHour + 1 < END_HOUR && hoursCount < 16) {
        this.applyTimelineSelection(sel.startHour, sel.endHour + 1, { silent: false });
      }
    });
    band.querySelector('[data-sel-op="clear"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      this.clearTimelineSelection();
    });

    track.appendChild(band);
  },

  tickNowLine() {
    if (this.viewMode !== "timeline") return;
    const track = $("calTlTrack");
    if (!track) return;
    const START_HOUR = this._tlStartHour ?? 0;
    const END_HOUR = this._tlEndHour ?? 24;
    const ROW_H = 52;
    const now = new Date();
    const isToday = this.selectedDate === DateUtils.toLocalDateStr(now);
    let nowLine = $("calTlNowLine");
    let pastShade = $("calTlPastShade");
    if (!isToday) {
      if (nowLine) nowLine.remove();
      return;
    }
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const clampedTop = Math.max(0, Math.min((END_HOUR - START_HOUR) * ROW_H, ((nowMin - START_HOUR * 60) / 60) * ROW_H));
    if (pastShade) pastShade.style.height = `${clampedTop}px`;
    if (nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60) {
      if (!nowLine) {
        nowLine = document.createElement("div");
        nowLine.id = "calTlNowLine";
        nowLine.className = "cal-tl-now-line";
        track.appendChild(nowLine);
      }
      nowLine.style.top = `${clampedTop}px`;
      nowLine.title = `Şu an: ${DateUtils.pad(now.getHours())}:${DateUtils.pad(now.getMinutes())}`;
    } else if (nowLine) {
      nowLine.remove();
    }
    track.querySelectorAll(".cal-tl-hour-hit[data-hour-min]").forEach((btn) => {
      const hMin = Number(btn.dataset.hourMin);
      if (hMin <= nowMin) {
        btn.disabled = true;
        btn.classList.add("is-past-hour");
      }
    });
  },

  renderTimeline(data) {
    const pane = $("calTimelinePane");
    if (!pane) return;
    const prevScrollEl = pane.querySelector(".cal-tl-scroll");
    const sameDate = this._timelineLastDate === this.selectedDate;
    if (prevScrollEl && sameDate) {
      this._timelineScrollTop = prevScrollEl.scrollTop;
    }
    if (!sameDate) {
      this._tlSelection = null;
      this._tlDragState = null;
    }

    const blocks = Array.isArray(data?.blocks) ? data.blocks : [];
    const allDay = Array.isArray(data?.allDayItems) ? data.allDayItems : [];
    const freeSlots = Array.isArray(data?.freeSlots) ? data.freeSlots : [];
    const conflicts = Array.isArray(data?.conflicts) ? data.conflicts : [];
    const clientCtx = this.getClientDayContext(this.selectedDate);
    const exams = (Array.isArray(data?.examBusy) && data.examBusy.length) ? data.examBusy : clientCtx.exams;
    const shifts = (Array.isArray(data?.shiftBusy) && data.shiftBusy.length) ? data.shiftBusy : clientCtx.shifts;
    const leaves = (Array.isArray(data?.leaveBusy) && data.leaveBusy.length) ? data.leaveBusy : clientCtx.leaves;
    const holiday = clientCtx.holiday;

    // Full 24-hour day grid (00:00 - 24:00)
    const START_HOUR = 0;
    const END_HOUR = 24;
    this._tlStartHour = START_HOUR;
    this._tlEndHour = END_HOUR;

    const ROW_H = 52;
    const totalH = (END_HOUR - START_HOUR) * ROW_H;

    const now = new Date();
    const todayStr = DateUtils.toLocalDateStr(now);
    const isToday = this.selectedDate === todayStr;
    const isPastDay = this.selectedDate < todayStr;
    const nowMin = now.getHours() * 60 + now.getMinutes();

    const examWeek = data?.examWeek || this.getExamWeekContext(this.selectedDate);
    let summaryText = "";
    if (isPastDay) {
      const pastParts = [];
      if (exams.length) pastParts.push(exams.length > 1 ? `${exams.length} sınav` : "Sınav günü");
      if (blocks.length) pastParts.push(`${blocks.length} plan`);
      pastParts.push("Geçmiş gün");
      summaryText = pastParts.join(" • ");
    } else {
      const parts = [];
      if (examWeek) {
        if (examWeek.phase === "start") parts.push(`${examWeek.label} Başlangıcı (1/${examWeek.total})`);
        else if (examWeek.phase === "end") parts.push(`${examWeek.label} Son Günü`);
        else if (examWeek.phase === "active") parts.push(`${examWeek.label} (${examWeek.dayIndex}/${examWeek.total})`);
        else if (examWeek.phase === "gap") parts.push(`${examWeek.label} Ara Günü`);
        else if (examWeek.phase === "eve") parts.push(`Yarın ${examWeek.label}`);
      } else if (exams.length) {
        parts.push(exams.length > 1 ? `${exams.length} sınav` : "Sınav Günü");
      }
      if (holiday && !exams.length) parts.push("Resmi Tatil");
      if (blocks.length) parts.push(`${blocks.length} saatli plan`);
      if (conflicts.length) parts.push(`${conflicts.length} çakışma`);
      if (!parts.length) {
        if (shifts.length) parts.push("Vardiya Günü");
        else if (leaves.length) parts.push("İzin Günü");
        else if (allDay.length) parts.push(`${allDay.length} tüm gün notu`);
        else summaryText = freeSlots.length > 0 ? "Gün müsait" : "Bugün kalan saat yok";
      }
      if (parts.length) summaryText = parts.join(" • ");
    }

    const topChips = [];
    const shownExamIds = new Set();
    exams.forEach((ex, idx) => {
      if (ex.itemId) shownExamIds.add(ex.itemId);
      const exP = Number(ex.priority) || 0;
      const dot = exP > 0 ? `<span class="cal-pill-prio-dot prio-${exP}" aria-hidden="true"></span>` : "";
      const titleAttr = isPastDay
        ? `${ex.type || "Sınav"}: ${ex.course}`
        : `${ex.type || "Sınav"}: ${ex.course} — Hazırlık planı oluşturmak için tıkla`;
      topChips.push(
        `<button type="button" class="cal-tl-allday-chip is-exam${exP === 3 ? " is-prio-3" : ""}" data-tl-exam-idx="${idx}" title="${escapeHtml(titleAttr)}" ${isPastDay ? "disabled" : ""}>` +
        `${dot}<span>${escapeHtml(ex.type || "Sınav")}: ${escapeHtml(ex.course)}${ex.time ? " • " + escapeHtml(ex.time) : ""}</span></button>`
      );
    });
    if (holiday) {
      topChips.push(`<span class="cal-tl-allday-chip is-holiday">${escapeHtml(holiday.name || holiday.shortName)}</span>`);
    }
    shifts.forEach((sh) => {
      topChips.push(`<span class="cal-tl-allday-chip is-shift">${escapeHtml(sh.label)}</span>`);
    });
    leaves.forEach((lv) => {
      topChips.push(`<span class="cal-tl-allday-chip is-leave">${escapeHtml(lv.title)}</span>`);
    });
    allDay.forEach((it) => {
      if (shownExamIds.has(it.id)) return;
      const p = Number(it.priority) || 0;
      const dot = p > 0 ? `<span class="cal-pill-prio-dot prio-${p}" aria-hidden="true"></span>` : "";
      topChips.push(
        `<button type="button" class="cal-tl-allday-chip is-allday-item" data-tl-allday-id="${escapeHtml(it.id)}" title="${isPastDay ? escapeHtml(it.title) : "Düzenlemek veya saat eklemek için tıkla"}" ${isPastDay ? "disabled" : ""}>` +
        `${dot}<span>${escapeHtml(it.title)}</span></button>`
      );
    });

    const hasPrepBlock = exams.length > 0 && blocks.some((b) => !b.completed && /\b(calis|hazirlik|tekrar|ozet)\w*/.test(DateTimeParser.normalize(b.title || "")));
    let quickStripActionHtml = "";
    if (!isPastDay && topChips.length) {
      if (exams.length && !hasPrepBlock) {
        quickStripActionHtml = `<button type="button" class="cal-tl-strip-action" id="calTlQuickPrepBtn" title="Bu sınav için sağdaki forma hazırlık bloğu doldur">${AURORA_ICONS.plus}<span>Hazırlık Planla</span></button>`;
      } else {
        quickStripActionHtml = `<button type="button" class="cal-tl-strip-action" id="calTlQuickNoteBtn" title="Bu güne saatsiz tüm gün notu ekle">${AURORA_ICONS.plus}<span>Not Ekle</span></button>`;
      }
    }

    const allDayHtml = topChips.length
      ? `<div class="cal-tl-allday-strip"><span class="cal-tl-allday-lbl">Gün Notu</span><div class="cal-tl-allday-chips">${topChips.join("")}</div>${quickStripActionHtml}</div>`
      : "";

    pane.innerHTML = `
      <div class="cal-tl-header">
        <strong class="cal-tl-date-title">${escapeHtml(DateUtils.formatLongTurkish(this.selectedDate))}</strong>
        <div class="cal-tl-header-right">
          ${!isPastDay ? `<span class="cal-tl-multi-hint" title="Birden fazla saat seçmek için sürükle veya Shift+Tıkla">Sürükle / Shift+Tıkla: Çoklu saat</span>` : ""}
          <span class="cal-tl-summary${isPastDay ? " is-past" : ""}${exams.length ? " is-exam-day" : ""}">${escapeHtml(summaryText)}</span>
        </div>
      </div>
      ${allDayHtml}
      <div class="cal-tl-scroll${isPastDay ? " is-past-day" : ""}" id="calTlScroll">
        <div class="cal-tl-canvas" style="height:${totalH}px;">
          <div class="cal-tl-hours">
            ${Array.from({ length: END_HOUR - START_HOUR }, (_, idx) => {
              const h = START_HOUR + idx;
              const isPastHr = isPastDay || (isToday && (h * 60 + 59) < nowMin);
              return `<div class="cal-tl-hour-row${isPastHr ? " is-past-hour" : ""}" style="height:${ROW_H}px;"><span>${String(h).padStart(2, "0")}:00</span></div>`;
            }).join("")}
          </div>
          <div class="cal-tl-track" id="calTlTrack"></div>
        </div>
      </div>
    `;

    // Interactive day-note strip handlers (exam prep prefill, all-day item edit, quick note)
    const prefillExamPrep = (ex) => {
      if (!ex || isPastDay) return;
      this.resetForm();
      if ($("calItemType")) $("calItemType").value = "event";
      if ($("calItemTitle")) $("calItemTitle").value = `${ex.course} ${ex.type || "Sınav"} Hazırlık`;
      if ($("calItemDate")) {
        $("calItemDate").value = this.selectedDate;
        this.syncPickerDisplay($("calItemDate"));
      }
      const p = Number(ex.priority) || 0;
      if ($("calItemPriority")) $("calItemPriority").value = String(p > 0 ? p : 2);
      if ($("calItemTags")) $("calItemTags").value = "sınav, hazırlık";
      $("calItemTitle")?.focus();
      Toast.show(`"${ex.course}" hazırlık planı forma dolduruldu — saat seçip ekleyebilirsin`);
    };

    pane.querySelectorAll("[data-tl-exam-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ex = exams[Number(btn.dataset.tlExamIdx)];
        if (ex) prefillExamPrep(ex);
      });
    });

    pane.querySelectorAll("[data-tl-allday-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.tlAlldayId;
        if (id) this.loadForEdit(id);
      });
    });

    $("calTlQuickPrepBtn")?.addEventListener("click", () => {
      if (exams[0]) prefillExamPrep(exams[0]);
    });

    $("calTlQuickNoteBtn")?.addEventListener("click", () => {
      this.resetForm();
      if ($("calItemType")) $("calItemType").value = "note";
      if ($("calItemTime")) {
        $("calItemTime").value = "";
        this.syncPickerDisplay($("calItemTime"));
      }
      $("calItemTitle")?.focus();
    });

    const track = $("calTlTrack");
    if (!track) return;

    if (isPastDay || isToday) {
      const shadeH = isPastDay
        ? totalH
        : Math.max(0, Math.min(totalH, ((nowMin - START_HOUR * 60) / 60) * ROW_H));
      const shade = document.createElement("div");
      shade.id = "calTlPastShade";
      shade.className = "cal-tl-past-shade";
      shade.style.height = `${shadeH}px`;
      track.appendChild(shade);
    }

    const finalizeDrag = () => {
      if (!this._tlDragState) return;
      const { anchorHour, currentHour } = this._tlDragState;
      this._tlDragState = null;
      track.classList.remove("is-dragging-range");
      this.applyTimelineSelection(anchorHour, currentHour, { focusTitle: true, silent: false });
    };

    for (let i = 0; i < END_HOUR - START_HOUR; i++) {
      const h = START_HOUR + i;
      const hStr = `${String(h).padStart(2, "0")}:00`;
      const hMin = h * 60;
      const isPastSlot = isPastDay || (isToday && hMin <= nowMin);

      if (!isPastSlot) {
        const hit = document.createElement("button");
        hit.type = "button";
        hit.className = "cal-tl-hour-hit";
        hit.dataset.hour = String(h);
        hit.dataset.hourMin = String(hMin);
        hit.style.top = `${i * ROW_H}px`;
        hit.style.height = `${ROW_H}px`;
        hit.innerHTML = `<span class="cal-tl-hour-ghost">${AURORA_ICONS.plus}<span>${hStr}</span></span>`;
        hit.title = `${hStr} için seç (çoklu saat için sürükle veya Shift+Tıkla)`;

        hit.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          if (!this._isHourSelectable(h)) {
            hit.disabled = true;
            hit.classList.add("is-past-hour");
            Toast.show("Geçmiş bir saat seçilemez");
            return;
          }
          e.preventDefault();

          // Shift+Click or Ctrl/Meta+Click extends existing range on the same day
          const existing = this._tlSelection && this._tlSelection.date === this.selectedDate ? this._tlSelection : null;
          if (existing && (e.shiftKey || e.ctrlKey || e.metaKey)) {
            const newStart = Math.min(existing.startHour, h);
            const newEnd = Math.max(existing.endHour, h);
            this.applyTimelineSelection(newStart, newEnd, { focusTitle: true, silent: false });
            return;
          }

          this._tlDragState = { anchorHour: h, currentHour: h };
          track.classList.add("is-dragging-range");
          this.applyTimelineSelection(h, h, { focusTitle: false, silent: true });

          const onUp = () => {
            window.removeEventListener("pointerup", onUp, true);
            window.removeEventListener("pointercancel", onUp, true);
            finalizeDrag();
          };
          window.addEventListener("pointerup", onUp, true);
          window.addEventListener("pointercancel", onUp, true);
        });

        hit.addEventListener("pointerenter", () => {
          if (!this._tlDragState) return;
          if (!this._isHourSelectable(h)) return;
          if (this._tlDragState.currentHour === h) return;
          this._tlDragState.currentHour = h;
          this.applyTimelineSelection(this._tlDragState.anchorHour, h, { focusTitle: false, silent: true });
        });

        track.appendChild(hit);
      }

      const line = document.createElement("div");
      line.className = "cal-tl-gridline";
      line.style.top = `${i * ROW_H}px`;
      track.appendChild(line);
    }

    if (isToday && nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60) {
      const nowLine = document.createElement("div");
      nowLine.id = "calTlNowLine";
      nowLine.className = "cal-tl-now-line";
      nowLine.style.top = `${((nowMin - START_HOUR * 60) / 60) * ROW_H}px`;
      nowLine.title = `Şu an: ${DateUtils.pad(now.getHours())}:${DateUtils.pad(now.getMinutes())}`;
      track.appendChild(nowLine);
    }

    // Place overlapping timed blocks into parallel side-by-side columns
    const activeSorted = [...blocks].sort((a, b) => a.startMin - b.startMin);
    const cols = [];
    const placements = activeSorted.map((b) => {
      let colIdx = cols.findIndex((endMin) => endMin <= b.startMin);
      if (colIdx === -1) {
        colIdx = cols.length;
        cols.push(b.endMin);
      } else {
        cols[colIdx] = b.endMin;
      }
      return { block: b, colIdx };
    });
    const colCount = Math.max(1, cols.length);

    placements.forEach(({ block, colIdx }) => {
      const clampedStart = Math.max(START_HOUR * 60, block.startMin);
      const clampedEnd = Math.min(END_HOUR * 60, Math.max(clampedStart + 30, block.endMin));
      const topPx = ((clampedStart - START_HOUR * 60) / 60) * ROW_H + 2;
      const heightPx = Math.max(36, ((clampedEnd - clampedStart) / 60) * ROW_H - 4);
      const widthPct = 100 / colCount;
      const leftPct = colIdx * widthPct;

      const durHrs = block.durationMin >= 60 ? Math.floor(block.durationMin / 60) : 0;
      const durRem = block.durationMin % 60;
      const durTag = block.durationMin && block.durationMin !== 60
        ? ` • ${durHrs ? (durRem ? `${durHrs}s ${durRem}dk` : `${durHrs} sa`) : `${durRem} dk`}`
        : "";

      const el = document.createElement("div");
      el.className =
        `cal-tl-block ${block.type === "event" ? "is-event" : "is-note"}` +
        (block.completed ? " is-completed" : "") +
        (block.conflict ? " is-conflict" : "") +
        (block.duplicate ? " is-duplicate" : "") +
        (block.priority ? ` prio-border-${block.priority}` : "");
      el.style.top = `${topPx}px`;
      el.style.height = `${heightPx}px`;
      el.style.left = `calc(${leftPct}% + 4px)`;
      el.style.width = `calc(${widthPct}% - 8px)`;
      el.innerHTML = `
        <div class="cal-tl-block-head">
          <span class="cal-tl-block-time">${escapeHtml(block.time)}–${escapeHtml(block.endTime)}${escapeHtml(durTag)}</span>
          ${block.conflict ? `<span class="cal-tl-warn-tag">Çakışma</span>` : ""}
          ${block.duplicate ? `<span class="cal-tl-warn-tag">Tekrar</span>` : ""}
          ${block.priority ? renderPriorityBadge(block.priority, { compact: true }) : ""}
        </div>
        <div class="cal-tl-block-title">${escapeHtml(block.title)}</div>
      `;
      if (!isPastDay) {
        el.title = "Saati değiştirmek için yukarı/aşağı sürükle • Düzenlemek için tıkla";
        el.addEventListener("pointerdown", (e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          e.preventDefault();

          const scrollEl = $("calTlScroll");
          const timeLblEl = el.querySelector(".cal-tl-block-time");
          const startY = e.clientY;
          const startScrollTop = scrollEl ? scrollEl.scrollTop : 0;
          const origStartMin = block.startMin;
          const durMin = Math.max(15, block.durationMin || 60);
          const minAllowed = isToday
            ? Math.min(23 * 60 + 45, Math.ceil((nowMin + 1) / 15) * 15)
            : 0;
          const maxAllowed = Math.max(minAllowed, END_HOUR * 60 - durMin);
          let curStartMin = origStartMin;
          let moved = false;
          let autoScrollRaf = null;
          let lastClientY = e.clientY;

          const formatMin = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

          const updateDragVisual = (clientY) => {
            lastClientY = clientY;
            const scrollDelta = scrollEl ? (scrollEl.scrollTop - startScrollTop) : 0;
            const dy = (clientY - startY) + scrollDelta;
            if (!moved && Math.abs(dy) < 6) return;
            if (!moved) {
              moved = true;
              el.classList.add("is-dragging-block");
              track.classList.add("is-dragging-range");
            }
            const rawDeltaMin = (dy / ROW_H) * 60;
            const snappedDelta = Math.round(rawDeltaMin / 15) * 15;
            curStartMin = Math.max(minAllowed, Math.min(maxAllowed, origStartMin + snappedDelta));
            const newEndMin = Math.min(END_HOUR * 60, curStartMin + durMin);
            el.style.top = `${((curStartMin - START_HOUR * 60) / 60) * ROW_H + 2}px`;
            if (timeLblEl) {
              timeLblEl.textContent = `${formatMin(curStartMin)}–${formatMin(newEndMin)}${durTag}`;
            }
          };

          const tickEdgeScroll = () => {
            if (!moved || !scrollEl) return;
            const rect = scrollEl.getBoundingClientRect();
            const edge = 44;
            if (lastClientY < rect.top + edge) {
              scrollEl.scrollTop = Math.max(0, scrollEl.scrollTop - 8);
              updateDragVisual(lastClientY);
            } else if (lastClientY > rect.bottom - edge) {
              scrollEl.scrollTop += 8;
              updateDragVisual(lastClientY);
            }
            autoScrollRaf = requestAnimationFrame(tickEdgeScroll);
          };

          const cleanup = () => {
            cancelAnimationFrame(autoScrollRaf);
            window.removeEventListener("pointermove", onMove, true);
            window.removeEventListener("pointerup", onUp, true);
            window.removeEventListener("pointercancel", onCancel, true);
            window.removeEventListener("keydown", onKey, true);
            el.classList.remove("is-dragging-block");
            track.classList.remove("is-dragging-range");
          };

          const onMove = (ev) => {
            const wasMoved = moved;
            updateDragVisual(ev.clientY);
            if (!wasMoved && moved && scrollEl) {
              autoScrollRaf = requestAnimationFrame(tickEdgeScroll);
            }
          };

          const onCancel = () => {
            cleanup();
            el.style.top = `${topPx}px`;
            if (timeLblEl) {
              timeLblEl.textContent = `${block.time}–${block.endTime}${durTag}`;
            }
          };

          const onKey = (ev) => {
            if (ev.key === "Escape") {
              ev.preventDefault();
              onCancel();
            }
          };

          const onUp = () => {
            cleanup();
            if (!moved) {
              this.loadForEdit(block.id);
              return;
            }
            if (curStartMin !== origStartMin) {
              const newTime = formatMin(curStartMin);
              DataStore.updateItem(block.id, { time: newTime });
              if (this.editingId === block.id && $("calItemTime")) {
                $("calItemTime").value = newTime;
                this.syncPickerDisplay($("calItemTime"));
              }
              Toast.show(`"${block.title}" ${newTime} saatine alındı`);
            } else {
              el.style.top = `${topPx}px`;
            }
          };

          window.addEventListener("pointermove", onMove, true);
          window.addEventListener("pointerup", onUp, true);
          window.addEventListener("pointercancel", onCancel, true);
          window.addEventListener("keydown", onKey, true);
        });
      }
      track.appendChild(el);
    });

    if (this._tlSelection && this._tlSelection.date === this.selectedDate) {
      this.renderTimelineSelectionOverlay();
    }

    const scrollEl = $("calTlScroll");
    if (scrollEl) {
      if (sameDate && this._timelineScrollTop !== null) {
        scrollEl.scrollTop = this._timelineScrollTop;
      } else if (isToday) {
        const targetPx = Math.max(0, ((nowMin - START_HOUR * 60) / 60) * ROW_H - 110);
        scrollEl.scrollTop = targetPx;
        this._timelineScrollTop = targetPx;
      } else if (blocks.length) {
        const firstPx = Math.max(0, ((blocks[0].startMin - START_HOUR * 60) / 60) * ROW_H - 40);
        scrollEl.scrollTop = firstPx;
        this._timelineScrollTop = firstPx;
      } else {
        // Default scroll to 08:00 on empty future/past days while keeping 00:00-07:00 scrollable above
        const defaultDayPx = 8 * ROW_H;
        scrollEl.scrollTop = defaultDayPx;
        this._timelineScrollTop = defaultDayPx;
      }
      this._timelineLastDate = this.selectedDate;
      scrollEl.addEventListener("scroll", () => {
        this._timelineScrollTop = scrollEl.scrollTop;
      }, { passive: true });
    }
  },

  render() {
    ViewScheduler.dirty.calendar = false;
    this.mountSmartControls();
    const localSched = this.computeLocalDaySchedule(this.selectedDate);
    this._lastScheduleData = localSched;
    this.syncCalendarModeUi();
    if (this.viewMode === "month") {
      this.renderGrid();
      this._gridDirty = false;
    } else {
      this._gridDirty = true;
      this.renderTimeline(localSched);
    }
    this.renderDetail();
    this.renderConflictBanner(localSched);
    this.renderMobileUpcoming();
    this.refreshSmartSchedule();
  },
};

const SettingsView = {
  _lastRoleRenderSig: null,

  init() {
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
      window.location.href = "/api/export";
      Toast.show("JSON yedek indiriliyor");
    });

    $("exportIcsBtn")?.addEventListener("click", () => {
      window.location.href = "/api/export/ics";
      Toast.show("Takvim (.ics) dışa aktarılıyor");
    });

    const expIcs = $("exportIcsBtn");
    if (expIcs && !$("importIcsInput")) {
      const lbl = document.createElement("label");
      lbl.className = "btn-soft";
      lbl.style.cursor = "pointer";
      lbl.title = "Google Takvim, Apple Takvim veya okul ders programından (.ics) etkinlikleri içeri aktar";
      lbl.innerHTML = `${AURORA_ICONS.importIcon}<span>Takvim İçe Aktar (.ics)</span><input type="file" id="importIcsInput" accept=".ics,text/calendar" class="is-hidden" />`;
      expIcs.insertAdjacentElement("afterend", lbl);
      $("importIcsInput")?.addEventListener("change", async (e) => {
        const file = e.target.files && e.target.files[0];
        e.target.value = "";
        if (!file) return;
        try {
          const icsText = await file.text();
          const res = await fetch("/api/import/ics", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ icsText }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || "Takvim içe aktarılamadı");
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
        const res = await fetch("/api/import", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || "Yedek yüklenemedi");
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
        <span class="settings-label">Vize & Final Tarihleri</span>
        <span class="settings-hint">Sınav tarihlerini ekle; takvimde vurgulanır ve tatil/mola önerilerinden hariç tutulur.</span>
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

    container.innerHTML = `
      <div class="role-sub-divider"></div>
      <div class="settings-row-header">
        <span class="settings-label">Çalışma Düzeni Modu</span>
        <span class="settings-hint">Sabit haftalık düzen veya değişken vardiya takvimini yapılandır.</span>
      </div>
      <div class="segmented-control" id="shiftModeSelector" style="grid-template-columns: 1fr 1fr; margin-bottom: 8px;">
        <button type="button" class="segment-btn ${shiftMode === "fixed" ? "is-selected" : ""}" data-shift-mode="fixed">
          Sabit Haftalık Düzen
        </button>
        <button type="button" class="segment-btn ${shiftMode === "shift" ? "is-selected" : ""}" data-shift-mode="shift">
          Vardiyalı / Değişken Düzen
        </button>
      </div>

      ${shiftMode === "fixed" ? `
        <div class="settings-row-header" style="margin-top: 6px;">
          <span class="settings-label">Haftalık İzin (Off) Günleri</span>
          <span class="settings-hint">İzinli olduğun günleri seç (Varsayılan: Cmt–Paz). Tatil köprü izinleri buna göre hesaplanır.</span>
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
          <span class="settings-label">Özel Vardiya Günleri</span>
          <span class="settings-hint">Haftadan haftaya değişen izin ve çalışma günlerini ekle.</span>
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
          <span class="settings-label">Planlı Yıllık / Özel İzinler</span>
          <span class="settings-hint">Kullanacağın izin aralıklarını gir; takvimde ve tatil motorunda hesaba katılsın.</span>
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
    container.querySelectorAll("#shiftModeSelector .segment-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const mode = btn.dataset.shiftMode;
        DataStore.updateUserSettings({ roleConfig: { ...roleConfig, shiftMode: mode } });
      });
    });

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
        throw new Error("Görsel AI için Ayarlar sekmesinden ücretsiz NVIDIA API anahtarını eklemen gerekir (anahtar yalnızca bilgisayarında saklanır).");
      }
      const todayStr = DateUtils.toLocalDateStr();

      const response = await fetch("/api/ai/vision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrls: imagesToSend,
          imageDataUrl: imagesToSend[0],
          hint: this.currentHint,
          context: { today: todayStr },
        }),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${response.status}`);
      }
      const result = await response.json();
      if (result.fallback && result.errorReason) {
        throw new Error(result.errorReason);
      }
      this.extractedItems = Array.isArray(result.items) ? result.items : [];
      this.queuedImages = [];
      this.renderQueue();
      this.showConfirmCard(result.summary || "Görsellerden planlar çıkarıldı.");
    } catch (err) {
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
const CommandPalette = {
  isOpen: false,
  selectedIndex: 0,
  currentResults: [],

  init() {
    const overlay = $("cmdOverlay");
    const input = $("cmdInput");
    if (!overlay || !input) return;

    $("cmdPaletteBtn")?.addEventListener("click", () => this.open());
    $("homeCmdTriggerBtn")?.addEventListener("click", () => this.open());
    $("sidebarBrandBtn")?.addEventListener("click", () => Router.navigate("home"));

    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) this.close();
    });

    input.addEventListener("input", () => {
      this.selectedIndex = 0;
      this.render();
    });

    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        this.close();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (this.currentResults.length) {
          this.selectedIndex = (this.selectedIndex + 1) % this.currentResults.length;
          this.highlightSelection();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (this.currentResults.length) {
          this.selectedIndex = (this.selectedIndex - 1 + this.currentResults.length) % this.currentResults.length;
          this.highlightSelection();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        const chosen = this.currentResults[this.selectedIndex];
        if (chosen && typeof chosen.run === "function") {
          this.close();
          chosen.run();
        }
      }
    });

    if (Array.isArray(window.__AURORA_PRELOAD__?.drawerItems) && !Array.isArray(window.__AURORA_DRAWER_ITEMS__)) {
      window.__AURORA_DRAWER_ITEMS__ = window.__AURORA_PRELOAD__.drawerItems;
    }
    window.addEventListener("aurora:drawerchange", () => {
      if (this.isOpen) this.render();
    });

    if (!window.__auroraGlobalShortcutsBound) {
      window.__auroraGlobalShortcutsBound = true;
      document.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
          e.preventDefault();
          if (this.isOpen) this.close();
          else this.open();
          return;
        }
        if (e.key === "Escape" && this.isOpen) {
          this.close();
          return;
        }
        if (e.altKey && !e.ctrlKey && !e.metaKey) {
          const map = { "1": "home", "2": "calendar", "3": "notes", "4": "holidays", "5": "vision", "6": "settings" };
          if (map[e.key]) {
            e.preventDefault();
            Router.navigate(map[e.key]);
            return;
          }
          if (e.key.toLowerCase() === "t") {
            e.preventDefault();
            ThemeManager.toggle();
          }
        }
      });
    }
  },

  open() {
    const overlay = $("cmdOverlay");
    const input = $("cmdInput");
    if (!overlay || !input) return;
    this.isOpen = true;
    this.selectedIndex = 0;
    overlay.classList.remove("is-hidden");
    input.value = "";
    this.render();
    if (!Array.isArray(window.__AURORA_DRAWER_ITEMS__)) {
      fetch("/api/drawer")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d && Array.isArray(d.items)) {
            window.__AURORA_DRAWER_ITEMS__ = d.items;
            if (this.isOpen) this.render();
          }
        })
        .catch(() => {});
    }
    requestAnimationFrame(() => input.focus());
  },

  close() {
    const overlay = $("cmdOverlay");
    if (!overlay) return;
    this.isOpen = false;
    overlay.classList.add("is-hidden");
  },

  _buildCommands() {
    return [
      { kind: "Sayfa", title: "Ana Sayfa", meta: "Alt+1", run: () => Router.navigate("home") },
      { kind: "Sayfa", title: "Takvim", meta: "Alt+2", run: () => Router.navigate("calendar") },
      { kind: "Sayfa", title: "Notlar", meta: "Alt+3", run: () => Router.navigate("notes") },
      { kind: "Sayfa", title: "Tatil & Mola Fırsatları", meta: "Alt+4", run: () => Router.navigate("holidays") },
      { kind: "Sayfa", title: "Aurora AI", meta: "Alt+5", run: () => Router.navigate("aurora-ai") },
      { kind: "Sayfa", title: "Ayarlar", meta: "Alt+6", run: () => Router.navigate("settings") },
      { kind: "Komut", title: "Açık / Koyu Tema Değiştir", meta: "Alt+T", run: () => ThemeManager.toggle() },
      { kind: "Komut", title: "Yeni Not Oluştur", meta: "Notlar", run: () => { Router.navigate("notes"); NotesView.resetEditor(); $("noteTitleInput")?.focus(); } },
      { kind: "Komut", title: "Takvimi .ics Olarak Dışa Aktar", meta: "İndir", run: () => { window.location.href = "/api/export/ics"; Toast.show("Takvim (.ics) indiriliyor"); } },
      { kind: "Komut", title: "JSON Yedek İndir", meta: "Yedek", run: () => { window.location.href = "/api/export"; Toast.show("JSON yedek indiriliyor"); } },
    ];
  },

  render() {
    const listEl = $("cmdList");
    const input = $("cmdInput");
    if (!listEl) return;

    const q = DateTimeParser.normalize((input?.value || "").trim());
    const commands = this._buildCommands();

    const itemEntries = DataStore.getAllItems().map((it) => ({
      kind: it.type === "event" ? "Etkinlik" : "Not",
      title: it.title,
      meta: it.date ? `${DateUtils.formatFriendlyTurkish(it.date)}${it.time ? " • " + it.time : ""}` : "Tarihsiz",
      completed: Boolean(it.completed),
      searchHay: DateTimeParser.normalize(`${it.title} ${it.content} ${it.tags.join(" ")} ${it.date}`),
      run: () => {
        if (it.date) {
          CalendarView.focusDate(it.date);
          Router.navigate("calendar");
        } else {
          Router.navigate("notes");
          NotesView.loadForEdit(it.id);
        }
      },
    }));

    const drawerRaw = Array.isArray(window.__AURORA_DRAWER_ITEMS__) ? window.__AURORA_DRAWER_ITEMS__ : [];
    const drawerCatMap = { text: "Çekmece • Metin", link: "Çekmece • Link", image: "Çekmece • Görsel" };
    const drawerEntries = drawerRaw.map((drw) => {
      let metaStr = "";
      if (drw.createdAt) {
        const dt = new Date(drw.createdAt);
        if (!Number.isNaN(dt.getTime())) {
          const dStr = DateUtils.toLocalDateStr(dt);
          const tStr = `${DateUtils.pad(dt.getHours())}:${DateUtils.pad(dt.getMinutes())}`;
          metaStr = `${DateUtils.formatFriendlyTurkish(dStr)} • ${tStr}`;
        }
      }
      if (!metaStr) {
        metaStr = drw.createdDate
          ? `${DateUtils.formatFriendlyTurkish(drw.createdDate)}${drw.createdTime ? " • " + drw.createdTime : ""}`
          : (drw.createdTime || "Çekmece");
      }
      return {
        kind: drawerCatMap[drw.category] || "Çekmece",
        title: drw.title || (drw.content ? String(drw.content).slice(0, 64) : "Çekmece Kaydı"),
        meta: metaStr,
        completed: false,
        searchHay: DateTimeParser.normalize(
          `${drw.title || ""} ${drw.content || ""} ${drw.note || ""} ${drw.url || ""} ${drw.platform || ""} ${drw.createdDate || ""} cekmece`
        ),
        run: () => {
          if (window.AuroraDesktop && typeof window.AuroraDesktop.openDrawerItem === "function") {
            window.AuroraDesktop.openDrawerItem(drw.id);
          } else if (drw.category === "link" && drw.url) {
            window.open(drw.url, "_blank", "noopener");
          } else if (drw.content || drw.title) {
            navigator.clipboard?.writeText(drw.content || drw.title).then(() => Toast.show("Çekmece kaydı panoya kopyalandı"));
          }
        },
      };
    });

    let results = [];
    if (!q) {
      results = [...commands.slice(0, 5), ...itemEntries.slice(0, 4), ...drawerEntries.slice(0, 4)];
    } else {
      const matchedItems = itemEntries.filter((x) => x.searchHay.includes(q)).slice(0, 6);
      const matchedDrawer = drawerEntries.filter((x) => x.searchHay.includes(q)).slice(0, 6);
      const matchedCmds = commands.filter((c) => DateTimeParser.normalize(`${c.title} ${c.kind} ${c.meta}`).includes(q));
      results = [...matchedItems, ...matchedDrawer, ...matchedCmds];
    }

    this.currentResults = results;
    if (this.selectedIndex >= results.length) this.selectedIndex = 0;

    listEl.innerHTML = "";
    if (!results.length) {
      listEl.innerHTML = `<div class="cmd-empty">Eşleşen kayıt veya komut bulunamadı.</div>`;
      return;
    }

    results.forEach((entry, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmd-item" + (idx === this.selectedIndex ? " is-selected" : "") + (entry.completed ? " is-completed" : "");
      btn.innerHTML = `
        <span class="cmd-item-left">
          <span class="cmd-kind-pill">${escapeHtml(entry.kind)}</span>
          <span class="cmd-item-title">${escapeHtml(entry.title)}</span>
        </span>
        <span class="cmd-item-meta">${escapeHtml(entry.meta)}</span>
      `;
      btn.addEventListener("mouseenter", () => {
        this.selectedIndex = idx;
        this.highlightSelection();
      });
      btn.addEventListener("click", () => {
        this.close();
        entry.run();
      });
      listEl.appendChild(btn);
    });
  },

  highlightSelection() {
    const listEl = $("cmdList");
    if (!listEl) return;
    listEl.querySelectorAll(".cmd-item").forEach((el, idx) => {
      el.classList.toggle("is-selected", idx === this.selectedIndex);
    });
  },
};

// ==========================================================================
// AI Settings Enhancer, Personalization Profile & Ambient Insights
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
        <code title="Seçerek veya kopyala butonuyla kopyalayabilirsin">${escapeHtml(FIXED_NVIDIA_MODEL)}</code>
        <span class="ai-model-pill-right">
          <button type="button" class="ai-model-copy-btn" title="Model ID'yi kopyala" aria-label="Model ID'yi kopyala">${AURORA_ICONS.copy}<span>Kopyala</span></button>
          <span class="ai-model-lock-badge">Sabit Model</span>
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
          Toast.show("Model ID kopyalandı");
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
          <strong>Ücretsiz & Sana Özel:</strong> NVIDIA API anahtarı <strong>ücretsizdir</strong> ve
          <strong>build.nvidia.com</strong> üzerinden kolayca alınabilir. Girdiğin anahtar yalnızca kendi
          bilgisayarında saklanır. Anahtarını eklediğinde tüm sekmelerde yapay zekâ incelemeleri, kişisel
          öneriler, not düzenleyici ve <strong>Aurora AI</strong> sekmesindeki <strong>Kişiselleştir</strong> menüsü kendiliğinden açılır.
          Anahtar girmezsen Aurora yerel özellikleriyle eksiksiz çalışmaya devam eder.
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
              <p class="view-subtitle">Aurora yapay zekâsının seninle nasıl konuşacağını ve planlarını nasıl düzenleyeceğini dilediğin gibi ayarla.</p>
            </div>
          </header>

          <div class="ai-profile-stack">
            <div class="settings-card">
              <div class="settings-row-header">
                <span class="settings-label">Kişisel Talimatlar</span>
                <span class="settings-hint">İstediğin kuralları doğal dille yaz; istersen <strong>Talimat Düzenle</strong> ile yapay zekânın en net anlayacağı biçime dönüştür.</span>
              </div>
              <textarea
                id="aiPersonalInstrInput"
                class="field-input"
                rows="4"
                maxlength="500"
                style="resize:vertical;min-height:98px;line-height:1.52;"
                placeholder="Örn: Kısa ve net cevap ver. Sınav dönemlerinde öncelikleri sıkı tut. Sabah 09:00-12:00 arası odak blokları öner."
              ></textarea>
              <div class="ai-instr-toolbar">
                <div class="ai-instr-toolbar-left">
                  <button type="button" class="ai-optimize-btn" id="aiOptimizePromptBtn" title="Yazdığın talimatı Prompt Engineering ilkeleriyle netleştir ve güçlendir">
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
                <span class="settings-hint">Tüm sekmelerdeki AI yorum ve yanıtlarının genel üslubunu seç.</span>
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
              <span class="ai-save-bar-hint">Talimat ve iletişim tarzını kaydettiğinde tüm sekmelere ve sohbete anında uygulanır.</span>
              <button type="button" class="btn-primary" id="aiProfileSaveBtn" style="padding:9px 22px;white-space:nowrap;">Kaydet</button>
            </div>

            <div class="settings-card">
              <div class="settings-row-header">
                <span class="settings-label">Otomatik AI Özellikleri</span>
                <span class="settings-hint">Bu anahtarlar açılıp kapatıldığında kendiliğinden kaydedilir.</span>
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
                    <small>Yeni kayıtlarda eksik kısa takvim başlığını, etiketi ve önceliği sessizce tamamlar.</small>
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
        const res = await fetch("/api/ai/polish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "note", title, content }),
        });
        const d = await res.json();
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
        const res = await fetch("/api/ai/optimize-prompt", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ instructions: rawText, tone }),
        });
        const d = await res.json();
        if (!d || !d.ok || !d.optimized) {
          Toast.show((d && d.error) || "Talimat düzenlenemedi");
          return;
        }
        this._prevInstrDraft = rawText;
        ta.value = d.optimized.slice(0, 500);
        updateCounter();
        undoBtn?.classList.remove("is-hidden");
        Toast.show("Talimatın Prompt Engineering ile güçlendirildi — Kaydet ile uygula");
      } catch (_) {
        Toast.show("Talimat düzenlenirken bağlantı hatası");
      } finally {
        optBtn.disabled = false;
        optBtn.innerHTML = origHtml;
      }
    });

    undoBtn?.addEventListener("click", () => {
      if (!ta || typeof this._prevInstrDraft !== "string") return;
      ta.value = this._prevInstrDraft;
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

    document.querySelectorAll("#aiToneSelector [data-ai-tone]").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#aiToneSelector [data-ai-tone]").forEach((b) => {
          const sel = b === btn;
          b.classList.toggle("is-selected", sel);
          b.setAttribute("aria-checked", String(sel));
        });
      });
    });

    $("aiAmbientEnabledToggle")?.addEventListener("change", async (e) => {
      const enabled = Boolean(e.target.checked);
      this.ambientEnabled = enabled;
      await DataStore.updateUserSettings({ aiAmbientEnabled: enabled }, { immediate: true });
      if (enabled) {
        AmbientAiManager.refresh(false);
        Toast.show("Aktif sekme incelemeleri açıldı");
      } else {
        AmbientAiManager.clearAll();
        Toast.show("Aktif sekme incelemeleri kapatıldı");
      }
    });

    $("aiAutoOrganizeToggle")?.addEventListener("change", async (e) => {
      const enabled = Boolean(e.target.checked);
      await DataStore.updateUserSettings({ aiAutoOrganize: enabled }, { immediate: true });
      Toast.show(enabled ? "Arka planda sessiz düzenleyici açıldı" : "Arka planda sessiz düzenleyici kapatıldı");
    });

    $("aiProfileSaveBtn")?.addEventListener("click", async () => {
      const instr = ($("aiPersonalInstrInput")?.value || "").trim().slice(0, 500);
      const activeToneBtn = document.querySelector("#aiToneSelector .is-selected");
      const tone = activeToneBtn?.dataset.aiTone || "balanced";
      const autoOrg = Boolean($("aiAutoOrganizeToggle")?.checked);
      const ambEn = Boolean($("aiAmbientEnabledToggle")?.checked);
      this.ambientEnabled = ambEn;

      await DataStore.updateUserSettings(
        {
          aiPersonalInstructions: instr,
          aiTone: tone,
          aiAutoOrganize: autoOrg,
          aiAmbientEnabled: ambEn,
        },
        { immediate: true }
      );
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
        const res = await fetch("/api/ai/organize", { method: "POST" });
        const d = await res.json();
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

  renderForm() {
    const st = DataStore.getUserSettings();
    const ta = $("aiPersonalInstrInput");
    if (ta && document.activeElement !== ta) {
      ta.value = st.aiPersonalInstructions || "";
    }
    const counter = $("aiInstrCharCount");
    if (counter && ta) counter.textContent = `${ta.value.length} / 500`;

    const tone = st.aiTone || "balanced";
    document.querySelectorAll("#aiToneSelector [data-ai-tone]").forEach((b) => {
      const sel = b.dataset.aiTone === tone;
      b.classList.toggle("is-selected", sel);
      b.setAttribute("aria-checked", String(sel));
    });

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
      const res = await fetch("/api/ai/status");
      if (!res.ok) return;
      const d = await res.json();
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
    this.insights = {};
    document.querySelectorAll(".aurora-ambient-bar").forEach((el) => el.remove());
  },

  async refresh(force = false) {
    if (this._inFlight) return;
    this._inFlight = true;
    clearTimeout(this._retryTimer);
    document.querySelectorAll(".aurora-ambient-bar").forEach((el) => el.classList.add("is-loading"));
    try {
      const res = await fetch(`/api/ai/ambient?force=${force ? "1" : "0"}`);
      if (!res.ok) return;
      const d = await res.json();
      if (d && d.disabled) {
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
        } else if (AiProfileManager.hasKey && d.rateLimited && this._retryCount < 2) {
          this._retryCount += 1;
          this._retryTimer = setTimeout(() => this.refresh(false), 5000);
        }
      }
    } catch (_) {
    } finally {
      this._inFlight = false;
      document.querySelectorAll(".aurora-ambient-bar").forEach((el) => el.classList.remove("is-loading"));
    }
  },

  _mountBar(viewId, tabKey, opts = {}) {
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

    if (bar.dataset.lastRenderSig === nextSig) return;
    const prevBodyHtml = bar.dataset.lastBodyHtml || "";
    bar.dataset.lastRenderSig = nextSig;
    bar.dataset.lastBodyHtml = bodyHtml;

    bar.classList.toggle("is-ai", isAi);
    const pillLblEl = bar.querySelector(".aurora-ambient-pill-label");
    if (pillLblEl && pillLblEl.textContent !== pillLabel) {
      pillLblEl.textContent = pillLabel;
    }

    const textEl = bar.querySelector(".aurora-ambient-text");
    if (textEl) {
      textEl.innerHTML = bodyHtml;
      if (!isNew && prevBodyHtml && prevBodyHtml !== bodyHtml && !PerfManager.isLite) {
        textEl.classList.remove("is-swapping");
        void textEl.offsetWidth;
        textEl.classList.add("is-swapping");
      }
    }
  },

  renderCalendarBar() {
    const isAi = this.mode === "ai";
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
    this.renderCalendarBar();
    this._mountBar("view-notes", "notes");
    this._mountBar("view-holidays", "holidays");
  },
};

// ==========================================================================
// Unified Aurora AI Hub (Chat, Sessions, Vision & Personalization Drawer)
// ==========================================================================
const AuroraAiHub = {
  sessions: [],
  activeSessionId: "",
  messages: [],
  pendingImages: [],
  historyOpen: true,
  settingsOpen: false,
  sending: false,
  searchQuery: "",

  init() {
    this.mountSidebarAndView();
    this.loadSessions();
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
          <svg class="nav-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z"></path>
            <path d="M5 19l1-2.5L8.5 15.5 6 14.5 5 12l-1 2.5-2.5 1 2.5 1L5 19z"></path>
          </svg>
          <span class="nav-label nav-label-stacked">Aurora<br>AI</span>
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
          <aside class="ai-hub-sidebar" id="aiHubSidebar" aria-label="Sohbet geçmişi">
            <div class="ai-hub-sb-top">
              <button type="button" class="ai-hub-new-btn" id="aiHubNewChatBtn">
                ${AURORA_ICONS.plus}<span>Yeni Sohbet</span>
              </button>
              <div class="ai-hub-search-wrap">
                <input type="text" id="aiHubSearchInput" class="ai-hub-search-input" placeholder="Sohbetlerde ara..." />
              </div>
            </div>
            <div class="ai-hub-sb-label">Son Sohbetler</div>
            <div class="ai-hub-session-list" id="aiHubSessionList"></div>
          </aside>

          <div class="ai-hub-main">
            <header class="ai-hub-topbar">
              <div class="ai-hub-topbar-left">
                <button type="button" class="icon-action-btn" id="aiHubToggleSbBtn" title="Sohbet geçmişini göster / gizle" aria-label="Geçmişi aç/kapat">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><line x1="9" y1="3" x2="9" y2="21"></line></svg>
                </button>
                <span class="ai-hub-chat-title" id="aiHubChatTitle">Yeni Sohbet</span>
              </div>
              <div class="ai-hub-topbar-right">
                <button type="button" class="ai-hub-prefs-btn" id="aiHubOpenPrefsBtn" title="AI Kişiselleştirme ve Talimatlar">
                  ${AURORA_ICONS.sliders}<span>Kişiselleştir</span>
                </button>
              </div>
            </header>

            <div class="ai-hub-stage" id="aiHubStage">
              <div class="ai-hub-welcome" id="aiHubWelcome">
                <div class="ai-hub-orb" aria-hidden="true">${AURORA_ICONS.sparkleLg}</div>
                <h2>Bugün aklında ne var?</h2>
                <p>Plan oluştur, takvimindeki çakışmaları düzenle, bilet veya ders programı ekran görüntüsü yükle.</p>
                <div class="ai-hub-starters">
                  <button type="button" class="ai-hub-starter-chip" data-starter="Bugünkü ve bu haftaki planlarımı kısaca özetle, öncelik sırası öner.">Bugünkü planımı özetle</button>
                  <button type="button" class="ai-hub-starter-chip" data-starter="Yarın öğleden sonra 2 saatlik odak çalışma bloğu planla.">Çalışma bloğu planla</button>
                  <button type="button" class="ai-hub-starter-chip" data-starter-img="1">${AURORA_ICONS.image}<span>Görsel / Bilet tara</span></button>
                </div>
              </div>
              <div class="ai-hub-messages is-hidden" id="aiHubMessages"></div>
            </div>

            <div class="ai-hub-composer-wrap" id="aiHubDropArea">
              <div class="ai-hub-img-strip is-hidden" id="aiHubImgStrip"></div>
              <form class="ai-hub-composer" id="aiHubForm">
                <input type="file" id="aiHubFileInput" accept="image/*" multiple class="is-hidden" />
                <button type="button" class="ai-hub-attach-btn" id="aiHubAttachBtn" title="Görsel ekle (en fazla 5 görsel — bilet, ders programı, not)">${AURORA_ICONS.plus}</button>
                <textarea id="aiHubInput" class="ai-hub-input" rows="1" placeholder="Aurora'ya bir şey sor, plan yaz veya görsel yapıştır..."></textarea>
                <button type="submit" class="btn-primary ai-hub-send-btn" id="aiHubSendBtn">Gönder</button>
              </form>
              <div class="ai-hub-footnote">Görselleri sürükleyip bırakabilir veya Ctrl+V ile yapıştırabilirsin (en fazla 5 görsel)</div>
            </div>
          </div>

          <div class="ai-hub-prefs-backdrop is-hidden" id="aiHubPrefsBackdrop">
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
    $("aiHubPrefsBackdrop")?.classList.remove("is-hidden");
  },

  closeSettingsDrawer() {
    this.settingsOpen = false;
    $("aiHubPrefsBackdrop")?.classList.add("is-hidden");
  },

  bindEvents() {
    $("aiHubNewChatBtn")?.addEventListener("click", () => this.startNewChat());
    $("aiHubToggleSbBtn")?.addEventListener("click", () => {
      this.historyOpen = !this.historyOpen;
      $("aiHubSidebar")?.classList.toggle("is-collapsed", !this.historyOpen);
    });
    $("aiHubOpenPrefsBtn")?.addEventListener("click", () => this.openSettingsDrawer());
    $("aiHubClosePrefsBtn")?.addEventListener("click", () => this.closeSettingsDrawer());
    $("aiHubPrefsBackdrop")?.addEventListener("click", (e) => {
      if (e.target === $("aiHubPrefsBackdrop")) this.closeSettingsDrawer();
    });

    $("aiHubSearchInput")?.addEventListener("input", (e) => {
      this.searchQuery = e.target.value.trim().toLocaleLowerCase("tr-TR");
      this.renderSessionList();
    });

    document.querySelectorAll("#aiHubWelcome .ai-hub-starter-chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        if (chip.dataset.starterImg) {
          $("aiHubFileInput")?.click();
          return;
        }
        const prompt = chip.dataset.starter || "";
        const inp = $("aiHubInput");
        if (inp && prompt) {
          inp.value = prompt;
          this.sendMessage();
        }
      });
    });

    const inp = $("aiHubInput");
    const autoResize = () => {
      if (!inp) return;
      inp.style.height = "auto";
      inp.style.height = `${Math.min(inp.scrollHeight, 140)}px`;
    };
    inp?.addEventListener("input", autoResize);
    inp?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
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
      if (e.key === "Escape" && this.settingsOpen) {
        this.closeSettingsDrawer();
      }
    });
  },

  async addImagesFromFiles(files) {
    for (const f of files) {
      if (this.pendingImages.length >= 5) {
        Toast.show("En fazla 5 görsel eklenebilir");
        break;
      }
      try {
        const dataUrl = await VisionView.compressImage(f, 1280, 0.80);
        this.pendingImages.push({ name: f.name || "Görsel", dataUrl });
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
    this.mountPersonalizeIntoDrawer();
    this.loadSessions();
  },

  async loadSessions() {
    try {
      const res = await fetch("/api/ai/sessions");
      if (!res.ok) return;
      const d = await res.json();
      if (d && d.ok && Array.isArray(d.sessions)) {
        this.sessions = d.sessions;
        this.renderSessionList();
      }
    } catch (_) {}
  },

  renderSessionList() {
    const list = $("aiHubSessionList");
    if (!list) return;
    const filtered = this.sessions.filter((s) => {
      if (!this.searchQuery) return true;
      return `${s.title} ${s.preview}`.toLocaleLowerCase("tr-TR").includes(this.searchQuery);
    });
    if (!filtered.length) {
      list.innerHTML = `<div class="ai-hub-empty-sb">${this.searchQuery ? "Eşleşen sohbet yok" : "Henüz kayıtlı sohbet yok"}</div>`;
      return;
    }
    list.innerHTML = "";
    filtered.forEach((s) => {
      const row = document.createElement("div");
      row.className = "ai-hub-session-row" + (s.id === this.activeSessionId ? " is-active" : "");
      row.innerHTML = `
        <button type="button" class="ai-hub-session-btn" title="${escapeHtml(s.title)}">
          <span class="ai-hub-session-title">${escapeHtml(s.title)}</span>
        </button>
        <button type="button" class="ai-hub-session-del" title="Sohbeti Sil" aria-label="Sil">${ICON_CLOSE}</button>
      `;
      row.querySelector(".ai-hub-session-btn")?.addEventListener("click", () => this.openSession(s.id));
      row.querySelector(".ai-hub-session-del")?.addEventListener("click", (e) => {
        e.stopPropagation();
        this.deleteSession(s.id);
      });
      list.appendChild(row);
    });
  },

  startNewChat() {
    this.activeSessionId = "";
    this.messages = [];
    this.pendingImages = [];
    this.renderPendingImages();
    if ($("aiHubChatTitle")) $("aiHubChatTitle").textContent = "Yeni Sohbet";
    this.renderMessages();
    this.renderSessionList();
    $("aiHubInput")?.focus();
  },

  async openSession(sessionId) {
    try {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(sessionId)}`);
      if (!res.ok) return;
      const d = await res.json();
      if (!d || !d.ok || !d.session) return;
      this.activeSessionId = d.session.id;
      this.messages = Array.isArray(d.session.messages) ? d.session.messages : [];
      if ($("aiHubChatTitle")) $("aiHubChatTitle").textContent = d.session.title || "Sohbet";
      this.renderMessages();
      this.renderSessionList();
    } catch (_) {}
  },

  async deleteSession(sessionId) {
    try {
      const res = await fetch(`/api/ai/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
      if (!res.ok) return;
      this.sessions = this.sessions.filter((s) => s.id !== sessionId);
      if (this.activeSessionId === sessionId) {
        this.startNewChat();
      } else {
        this.renderSessionList();
      }
      Toast.show("Sohbet silindi");
    } catch (_) {}
  },

  renderMessages() {
    const welcome = $("aiHubWelcome");
    const box = $("aiHubMessages");
    const stage = $("aiHubStage");
    if (!box) return;

    if (!this.messages.length) {
      welcome?.classList.remove("is-hidden");
      box.classList.add("is-hidden");
      box.innerHTML = "";
      return;
    }

    welcome?.classList.add("is-hidden");
    box.classList.remove("is-hidden");
    box.innerHTML = "";

    this.messages.forEach((m) => {
      const item = document.createElement("div");
      item.className = `ai-hub-msg is-${m.role === "user" ? "user" : "assistant"}`;
      const imgTag = m.imagesCount ? `<div class="ai-hub-msg-img-badge">${AURORA_ICONS.image}<span>${m.imagesCount} görsel eklendi</span></div>` : "";
      item.innerHTML = `
        <div class="ai-hub-bubble">
          ${imgTag}
          <div class="ai-hub-msg-text">${escapeHtml(m.content || "")}</div>
        </div>
      `;

      if (m.role !== "user" && Array.isArray(m.actions) && m.actions.length) {
        const actsWrap = document.createElement("div");
        actsWrap.className = "ai-hub-actions";
        m.actions.forEach((act) => {
          const btn = document.createElement("button");
          btn.type = "button";
          const isDel = act.op === "delete";
          const isOpen = act.mode === "open" && act.existingItemId;
          btn.className = `ai-hub-act-btn${isDel ? " is-danger" : ""}`;
          const when = [act.date ? DateUtils.formatFriendlyTurkish(act.date) : "", act.time || ""].filter(Boolean).join(" ");
          btn.innerHTML = isDel
            ? `${AURORA_ICONS.trash}<span>Sil: ${escapeHtml(act.label || act.title)}</span>`
            : isOpen
              ? `${AURORA_ICONS.external}<span>Takvimde Aç: ${escapeHtml(act.title)}</span>`
              : `${AURORA_ICONS.plus}<span>${escapeHtml(act.title)}${when ? " (" + escapeHtml(when) + ")" : ""}</span>`;
          btn.addEventListener("click", () => {
            if (isDel && act.itemId) {
              DataStore.deleteItem(act.itemId);
              btn.disabled = true;
              btn.innerHTML = `${ICON_CHECK}<span>Silindi: ${escapeHtml(act.title)}</span>`;
              Toast.show("Kayıt silindi");
            } else if (isOpen) {
              if (act.existingDate) CalendarView.focusDate(act.existingDate);
              Router.navigate("calendar");
            } else {
              DataStore.createItem({
                type: act.type === "note" ? "note" : "event",
                title: act.title || act.label || "AI Plan",
                content: act.content || "",
                date: act.date || "",
                time: act.time || "",
                priority: Number(act.priority) || 0,
                tags: Array.isArray(act.tags) ? act.tags : [],
                shortLabel: act.shortLabel || "",
                source: "ai-hub",
              });
              btn.disabled = true;
              btn.innerHTML = `${ICON_CHECK}<span>Eklendi: ${escapeHtml(act.title)}</span>`;
              Toast.show("Takvime eklendi");
            }
          });
          actsWrap.appendChild(btn);
        });
        item.querySelector(".ai-hub-bubble")?.appendChild(actsWrap);
      }

      box.appendChild(item);
    });

    if (stage) {
      requestAnimationFrame(() => { stage.scrollTop = stage.scrollHeight; });
    }
  },

  async sendMessage(overrideText = "") {
    if (this.sending) return;
    const inp = $("aiHubInput");
    const text = (overrideText || inp?.value || "").trim();
    const imgs = this.pendingImages.map((x) => x.dataUrl);
    if (!text && !imgs.length) return;

    this.sending = true;
    const sendBtn = $("aiHubSendBtn");
    if (sendBtn) sendBtn.disabled = true;
    if (inp && !overrideText) {
      inp.value = "";
      inp.style.height = "auto";
    }
    this.pendingImages = [];
    this.renderPendingImages();

    // Create a persisted session on first message
    if (!this.activeSessionId) {
      try {
        const sRes = await fetch("/api/ai/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: (text || "Görsel Analizi").slice(0, 52) }),
        });
        const sd = await sRes.json();
        if (sd && sd.ok && sd.session) {
          this.activeSessionId = sd.session.id;
          if ($("aiHubChatTitle")) $("aiHubChatTitle").textContent = sd.session.title;
        }
      } catch (_) {}
    }

    const targetSessionId = this.activeSessionId;
    const histSnapshot = this.messages.slice(-10).map((m) => ({ role: m.role, content: m.content }));
    this.messages.push({ role: "user", content: text || "Görseli incele", imagesCount: imgs.length });
    this.messages.push({ role: "assistant", content: "Düşünüyor...", actions: [], _pending: true });
    this.renderMessages();

    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          sessionId: targetSessionId,
          history: histSnapshot,
          imageDataUrls: imgs,
        }),
      });
      const d = await res.json();
      if (this.activeSessionId === targetSessionId) {
        this.messages = this.messages.filter((m) => !m._pending);
        this.messages.push({
          role: "assistant",
          content: (d && d.reply) || "Yanıt alınamadı, tekrar dener misin?",
          actions: Array.isArray(d?.actions) ? d.actions : [],
        });
        if (d?.session?.title && $("aiHubChatTitle")) {
          $("aiHubChatTitle").textContent = d.session.title;
        }
        this.renderMessages();
      }
      this.loadSessions();
    } catch (_) {
      if (this.activeSessionId === targetSessionId) {
        this.messages = this.messages.filter((m) => !m._pending);
        this.messages.push({ role: "assistant", content: "Bağlantı hatası oluştu, lütfen tekrar dene.", actions: [] });
        this.renderMessages();
      }
    } finally {
      this.sending = false;
      if (sendBtn) sendBtn.disabled = false;
      inp?.focus();
    }
  },
};

window.AuroraAiHub = AuroraAiHub;


// ==========================================================================
// Daily AI Quick Action Sync (Priority Accuracy, Green->Purple Morph, Silent Open)
// ==========================================================================
const DailyAiActionEnhancer = {
  actions: [],
  _observer: null,
  _rafId: null,
  _fetchWrapped: false,

  _normLabel(str) {
    return DateTimeParser.normalize(String(str || "").replace(/\s+/g, " ").trim());
  },

  _extractButtonLabel(btn) {
    if (!btn) return "";
    const clone = btn.cloneNode(true);
    clone.querySelectorAll(".prio-badge, svg").forEach((el) => el.remove());
    return clone.textContent.replace(/[+↗✓•]/g, " ").replace(/\s+/g, " ").trim();
  },

  _findMatchingItem(act) {
    const items = DataStore.getAllItems();
    if (act.existingItemId) {
      const exact = items.find((i) => i.id === act.existingItemId);
      if (exact) return exact;
    }
    const targetTitle = this._normLabel(act.title || act.label || "");
    const targetLabel = this._normLabel(act.label || "");
    if (!targetTitle && !targetLabel) return null;

    return items.find((it) => {
      if (it.completed) return false;
      if (act.date && it.date && act.date !== it.date) return false;
      const itTitle = this._normLabel(it.title || "");
      if (!itTitle) return false;
      return (
        (targetTitle && (itTitle === targetTitle || itTitle.includes(targetTitle) || targetTitle.includes(itTitle))) ||
        (targetLabel && itTitle === targetLabel)
      );
    }) || null;
  },

  _setChipPriorityBadge(btn, priority) {
    const p = Number(priority) || 0;
    const oldBadge = btn.querySelector(".prio-badge");
    if (p === 0) {
      if (oldBadge) oldBadge.remove();
      return;
    }
    const nextNode = createPriorityBadgeNode(p);
    if (!nextNode) return;
    if (oldBadge) oldBadge.replaceWith(nextNode);
    else btn.appendChild(nextNode);
  },

  _setChipIcon(btn, svgMarkup) {
    const existingSvg = btn.querySelector("svg");
    if (!existingSvg) return;
    const tmp = document.createElement("span");
    tmp.innerHTML = svgMarkup;
    const nextSvg = tmp.firstElementChild;
    if (nextSvg) existingSvg.replaceWith(nextSvg);
  },

  _applyOpenState(btn, item, act) {
    btn.dataset.dailyState = "open";
    btn.dataset.dailyItemId = item.id;
    btn.dataset.dailyItemDate = item.date || act.existingDate || act.date || DateUtils.toLocalDateStr();
    btn.disabled = false;
    btn.classList.remove("is-daily-just-added", "is-added");
    btn.classList.add("is-daily-open");
    this._setChipIcon(btn, AURORA_ICONS.external);
    this._setChipPriorityBadge(btn, item.priority);
    btn.title = "Takvimde aç";
  },

  _syncDom() {
    const homeEl = $("view-home");
    if (!homeEl || !this.actions.length) return;

    const candidates = Array.from(homeEl.querySelectorAll("button")).filter((btn) => {
      if (btn.closest("#quickPlanForm, .suggestion-chips, #todayPlansBody, #homeCmdTriggerBtn, .aurora-ambient-bar")) {
        return false;
      }
      return Boolean(btn.querySelector(".prio-badge") || btn.className.includes("action") || btn.className.includes("quick"));
    });

    candidates.forEach((btn) => {
      if (btn.classList.contains("is-daily-just-added")) return;
      const btnText = this._normLabel(this._extractButtonLabel(btn));
      if (!btnText) return;

      const matchedAct = this.actions.find((act) => {
        const lbl = this._normLabel(act.label || act.title || "");
        return lbl && (btnText === lbl || btnText.includes(lbl) || lbl.includes(btnText));
      });
      if (!matchedAct) return;

      btn._auroraDailyAction = matchedAct;
      const existing = this._findMatchingItem(matchedAct);
      if (existing) {
        this._applyOpenState(btn, existing, matchedAct);
      } else {
        btn.dataset.dailyState = "add";
        btn.classList.remove("is-daily-open");
        this._setChipPriorityBadge(btn, matchedAct.priority);
      }

      if (btn.dataset.dailyEnhBound === "1") return;
      btn.dataset.dailyEnhBound = "1";

      btn.addEventListener(
        "click",
        (e) => {
          const act = btn._auroraDailyAction;
          if (!act) return;
          e.preventDefault();
          e.stopImmediatePropagation();

          // Navigate quietly if already in calendar (no "already exists" warning toast)
          const liveExisting = this._findMatchingItem(act);
          if (btn.dataset.dailyState === "open" || liveExisting) {
            const targetDate =
              (liveExisting && liveExisting.date) ||
              btn.dataset.dailyItemDate ||
              act.existingDate ||
              act.date ||
              DateUtils.toLocalDateStr();
            if (liveExisting) this._applyOpenState(btn, liveExisting, act);
            CalendarView.focusDate(targetDate);
            Router.navigate("calendar");
            return;
          }

          // Create item with the exact priority displayed on the chip
          const prio = [0, 1, 2, 3].includes(Number(act.priority)) ? Number(act.priority) : 0;
          const targetDate = act.date || DateUtils.toLocalDateStr();
          const created = DataStore.createItem({
            type: act.type === "note" ? "note" : "event",
            title: String(act.title || act.label || "Plan").trim(),
            content: String(act.content || "").trim(),
            date: targetDate,
            time: act.time || "",
            tags: Array.isArray(act.tags) ? act.tags.slice(0, 2) : [],
            priority: prio,
            shortLabel: typeof act.shortLabel === "string" ? act.shortLabel : "",
            source: "daily-ai",
          });

          act.existingItemId = created.id;
          act.existingDate = created.date;
          act.mode = "open";

          // Transition: green confirmation -> purple open chip after 850ms
          btn.disabled = true;
          btn.classList.remove("is-daily-open");
          btn.classList.add("is-daily-just-added");
          this._setChipIcon(btn, ICON_CHECK);
          this._setChipPriorityBadge(btn, created.priority);
          Toast.show("Takvime eklendi");

          setTimeout(() => {
            if (!btn.isConnected) return;
            this._applyOpenState(btn, created, act);
          }, 850);
        },
        true
      );
    });
  },

  scheduleSync() {
    if (this._rafId) return;
    this._rafId = requestAnimationFrame(() => {
      this._rafId = null;
      this._syncDom();
    });
  },

  setActions(list) {
    if (!Array.isArray(list)) return;
    this.actions = list.map((a) => ({ ...a }));
    this.scheduleSync();
    setTimeout(() => this._syncDom(), 120);
  },

  init() {
    if (!this._fetchWrapped && typeof window.fetch === "function") {
      this._fetchWrapped = true;
      const origFetch = window.fetch.bind(window);
      window.fetch = async (...args) => {
        const res = await origFetch(...args);
        try {
          const url = typeof args[0] === "string" ? args[0] : (args[0]?.url || "");
          if (url.includes("/api/ai/daily") && res && res.ok) {
            res.clone().json().then((d) => {
              if (d && d.data && Array.isArray(d.data.quickActions)) {
                this.setActions(d.data.quickActions);
              }
            }).catch(() => {});
          }
        } catch (_) {}
        return res;
      };
    }

    const cachedActions = DataStore.state?.dailyAiCache?.quickActions;
    if (Array.isArray(cachedActions) && cachedActions.length) {
      this.setActions(cachedActions);
    }

    const homeEl = $("view-home");
    if (homeEl && !this._observer) {
      this._observer = new MutationObserver(() => this.scheduleSync());
      this._observer.observe(homeEl, { childList: true, subtree: true });
    }
  },
};

document.addEventListener("DOMContentLoaded", () => {
  const safeInit = (name, fn) => {
    try {
      fn();
    } catch (e) {
      console.error(`[INIT ERROR] ${name}:`, e);
    }
  };

  safeInit("PerfManager", () => PerfManager.init());
  safeInit("DataStore", () => DataStore.init());
  safeInit("ThemeManager", () => {
    ThemeManager.ensureSystemOption();
    ThemeManager.initSystemListener();
    ThemeManager.apply(DataStore.getUserSettings().theme);
  });
  safeInit("SidebarCleanup", () => {
    ["sidebarBrandBtn", "cmdPaletteBtn", "themeToggleBtn"].forEach((id) => $(id)?.remove());
    document.querySelectorAll(".sidebar-brand, .sidebar-footer").forEach((el) => el.remove());
    const lockSeasonBadge = () => {
      const root = $("view-settings");
      if (!root) return;
      root.querySelectorAll("span, div, p, strong, small, button").forEach((el) => {
        if (el.children.length > 1) return;
        const txt = (el.textContent || "").trim().toLocaleLowerCase("tr-TR");
        if (txt.includes("sezon aktif")) {
          el.dataset.staticBadge = "1";
          el.style.cursor = "default";
          el.style.pointerEvents = "none";
          el.style.userSelect = "none";
        }
      });
    };
    lockSeasonBadge();
    setTimeout(lockSeasonBadge, 600);
  });
  safeInit("StripPrioStars", () => stripPriorityStarsInDom(document));
  safeInit("AiProfileManager", () => AiProfileManager.init());
  safeInit("AuroraAiHub", () => AuroraAiHub.init());
  safeInit("Router", () => Router.init());
  safeInit("HomeView", () => HomeView.init());
  safeInit("NotesView", () => NotesView.init());
  safeInit("CalendarView", () => CalendarView.init());
  safeInit("SettingsView", () => SettingsView.init());
  safeInit("ClockManager", () => ClockManager.start());
  safeInit("VisionView", () => VisionView.init());
  safeInit("AiSettingsEnhancer", () => AiSettingsEnhancer.init());
  safeInit("AmbientAiManager", () => AmbientAiManager.init());
  safeInit("DailyAiActionEnhancer", () => DailyAiActionEnhancer.init());
  safeInit("CommandPalette", () => CommandPalette.init());

  $("themeToggleBtn")?.addEventListener("click", () => ThemeManager.toggle());

  DataStore.subscribe((_, type, changedKeys) => {
    if (type === "items") {
      ViewScheduler.markDirty("home", "notes", "calendar");
      DailyAiActionEnhancer.scheduleSync();
      AmbientAiManager.scheduleRefresh();
    } else if (type === "settings") {
      const keys = Array.isArray(changedKeys) ? changedKeys : null;
      const onlyUiMeta = keys && keys.every((k) => k === "lastView" || k === "theme");
      if (!onlyUiMeta) AiProfileManager.syncStatusFromServer();
      const roleChanged = !keys || keys.includes("role") || keys.includes("roleConfig");
      const nameChanged = !keys || keys.includes("name");
      if (nameChanged) ClockManager.render(Router.currentView === "home");
      if (roleChanged) {
        HomeView.renderRoleBadge();
        ViewScheduler.markDirty("settings", "calendar", "holidays");
      }
    }
  });
});