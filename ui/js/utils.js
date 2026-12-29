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
  userSettings: { name: "", role: "student", theme: "system" },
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
const IS_DESKTOP_APP = () => (typeof AuroraApi !== "undefined" ? AuroraApi.isDesktop() : document.documentElement.classList.contains("desktop-app"));

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

const DateUtils = {
  _fullDate: new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric" }),
  _weekday: new Intl.DateTimeFormat("tr-TR", { weekday: "long" }),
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

  // Only format visible AI copy. Calendar records and native commands keep ISO dates.
  formatAiDates(text) {
    return String(text ?? "").replace(/https?:\/\/\S+|\b(\d{4})-(\d{2})-(\d{2})\b/g,
      (raw, year, month, day) => year && this.parseLocalDate(raw) ? [day, month, year].join(".") : raw);
  },

  canSuggest(action, now = new Date()) {
    if (!action || typeof action !== "object") return false;
    if (action.op === "delete" || action.op === "addWeek" || action.mode === "open") return true;
    const today = this.toLocalDateStr(now);
    const date = action.date || today;
    if (!this.parseLocalDate(date) || date < today) return false;
    if (!action.time) return true;
    const match = /^([01]?\d|2[0-3])[:.]([0-5]\d)$/.exec(action.time);
    return Boolean(match) && (date > today ||
      Number(match[1])*60 + Number(match[2]) > now.getHours()*60 + now.getMinutes());
  },

  formatLongTurkish(dateOrStr) {
    const dt = typeof dateOrStr === "string" ? this.parseLocalDate(dateOrStr) : dateOrStr;
    if (!dt) return "";
    const datePart = this._fullDate.format(dt);
    const dayPart = this._weekday.format(dt);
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
    "gecirme", "gecirmek", "zaman", "vakit", "yapma", "yapmak", "etmek", "plani",
    "hazirla", "kontrol", "bitir", "tamamla", "unutma", "ara", "sor", "ver", "gel", "kal",
    "stix", "stixten", "stixe", "mail", "mailden", "whatsapp", "wp", "online", "uzerinden",
  ]),

  quickType(text, parsed, suggested) {
    const words = DateTimeParser.normalize(text);
    if (/\b(?:not(?:\s+(?:al|et|olarak|ekle)|\s*:)|notum|notu|notlara|notlarima|fikir|fikri)\b/.test(words) ||
        /(?:^|\s)not\s*:/.test(words)) return "note";
    if (parsed.date || parsed.time) return "event";
    return suggested === "event" ? "event" : "note";
  },

  quickLabel(text, proposed) {
    const label = typeof proposed === "string" ? proposed.trim() : "";
    if (/^[\p{L}\p{N}][\p{L}\p{N} '-]{0,13}$/u.test(label) &&
        !this.ignoreWords.has(DateTimeParser.normalize(label))) return label;
    return this.extractShortLabel({title:text});
  },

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

    if (/\bkeyif(?:li)?\b/.test(norm)) return "Keyif";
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
      .replace(/[’‘ʼ＇]/g, "'")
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
      const mBugun = this._matchBounded(norm, "today|bugun(?:'?(?:d[ae]|e))?");
      const mYarin = !mBugun ? this._matchBounded(norm, "tomorrow|yarin(?:'?(?:d[ae]|a))?|ertesi\\s+gun(?:'?(?:d[ae]|e))?") : null;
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

    if (!date) {
      const weekday=/(?:^|\s)(?:(next)\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i.exec(norm);
      if(weekday){
        const dow="sunday monday tuesday wednesday thursday friday saturday".split(" ").indexOf(weekday[2]);
        let delta=(dow+7-today.getDay())%7;
        if(weekday[1] && !delta) delta=7;
        date=DateUtils.toLocalDateStr(DateUtils.addDays(today,delta));
        dateSpans.push([weekday.index,weekday.index+weekday[0].length]);
      }
    }
    // One match owns both the parsed clock and the full span removed from the title.
    // Never backtrack to just the hour when a minute component is present.
    const clock = this._matchBounded(timeNorm,
      String.raw`(?:(?:saat|at)\s+)?([01]?\d|2[0-3])[.:]([0-5]\d)(?:'?[dt][ae])?`) ||
      this._matchBounded(timeNorm, String.raw`saat\s+([01]?\d|2[0-3])(?![.:]\d)(?:'?[dt][ae])?`);
    if (clock) {
      const [, , , hour, minute = "00"] = clock.match;
      time = DateUtils.pad(Number(hour)) + ":" + minute;
      timeSpans.push([clock.start, clock.end]);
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

