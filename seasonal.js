/**
 * Aurora — Sürekli Kuzey Işıkları, Kış / Yılbaşı Atmosferi & AI Sohbet Maskotu
 * - Kuzey Işıkları (#seasonalAuroraTopGlow) yılın her günü aktiftir.
 * - Her kart kendi kimliğine (item.id / başlık hash) bağlı sabit, benzersiz kar şekline sahiptir.
 */

const SeasonalAtmosphere = (() => {
  const PREVIEW_KEY = "auroraSeasonPreview";

  const SNOWMAN_QUIPS = [
    "Ho ho! Bugünü birlikte planlayalım mı? ❄️",
    "Tıkla, takvimine hızlıca göz atalım ☃️",
    "Yeni bir plan eklemek ister misin? ✨",
  ];

  const STAR_QUIPS = [
    "Aurora AI ile sohbet et ✨",
    "Bugün neye odaklanalım? ✨",
    "Tıkla, planını birlikte düzenleyelim ✨",
  ];

  // 8 birbirinden tamamen farklı, doğal yağmış görünümlü kar birikintisi
  const SNOW_DRIFT_VARIANTS = [
    `<svg viewBox="0 0 400 18" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path class="snow-cap-shadow" d="M8,8.2 C26,2.8 54,1.2 84,4.8 C108,7.4 130,4.2 156,5.4 C184,6.4 206,2.2 236,5.2 C262,7.8 282,5.6 306,3.2 C332,1 356,4 378,6.6 C388,7.6 393,6.2 395,7.8 C380,11.8 354,10.8 332,9.6 C304,8 282,12 254,9.6 C228,7.6 204,11.4 176,10 C146,8.6 122,11.8 94,9.6 C66,7.4 40,11.6 18,9.6 Z"/>
      <path class="snow-cap-base" d="M8,6.8 C26,1.6 54,0.2 84,3.8 C108,6.2 130,3.2 156,4.4 C184,5.4 206,1.2 236,4.2 C262,6.6 282,4.6 306,2.2 C332,0.2 356,3 378,5.4 C388,6.4 393,5 395,6.4 C380,10.2 354,9.2 332,8 C304,6.6 282,10.4 254,8.2 C228,6.2 204,9.8 176,8.6 C146,7.2 122,10.2 94,8.2 C66,6.2 40,10 18,8 Z"/>
      <path class="snow-cap-body" d="M12,6.2 C28,1.8 54,0.8 82,3.8 C104,5.8 128,3.4 154,4.4 C180,5.2 206,1.6 234,4.2 C258,6.4 278,4.6 304,2.4 C330,0.6 354,3.2 376,5.4 C386,6.2 390,5.4 392,6.2 C378,8.4 352,7.8 328,7 C302,6 280,8.2 254,7 C228,5.6 204,7.8 176,7.2 C148,6.4 124,8.2 96,7 C68,5.6 42,8 20,6.8 Z"/>
      <path class="snow-cap-crest" d="M28,2.6 C50,1 70,2 86,3.8 C66,3.2 44,3.6 28,2.6 Z M292,2.4 C318,0.8 344,1.8 362,3.8 C338,3 312,3 292,2.4 Z"/>
      <ellipse class="snow-cap-speck" cx="156" cy="11.2" rx="6.5" ry="1.4"/>
    </svg>`,
    `<svg viewBox="0 0 400 18" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path class="snow-cap-shadow" d="M18,7.8 C42,4.2 66,6.6 96,3 C126,0.2 162,1.8 188,5.4 C210,7.8 232,6.4 256,4.2 C280,2 304,3.4 332,5.8 C354,7.6 374,3.8 390,6.8 C378,10.8 354,11.4 328,9.2 C300,7.2 276,11.2 248,9.6 C222,8.4 196,11.8 168,9.6 C138,7.4 112,11 82,9.6 C56,8.2 32,10.6 18,7.8 Z"/>
      <path class="snow-cap-base" d="M18,6.4 C42,3.2 66,5.4 96,2 C126,-0.6 162,0.8 188,4.2 C210,6.6 232,5.2 256,3.2 C280,1 304,2.4 332,4.6 C354,6.4 374,2.8 390,5.6 C378,9.2 354,9.8 328,7.8 C300,6 276,9.4 248,8.2 C222,7 196,10.2 168,8.2 C138,6.2 112,9.4 82,8.2 C56,7 32,9 18,6.4 Z"/>
      <path class="snow-cap-body" d="M22,5.8 C44,3.2 68,5.2 96,2.2 C124,0.2 160,1.2 186,4.2 C208,6.2 230,5 254,3.2 C278,1.3 302,2.6 330,4.6 C352,6.2 372,3 386,5.4 C374,7.8 350,8 326,6.8 C298,5.4 274,7.6 248,6.8 C222,6 196,8.2 168,6.8 C140,5.6 114,7.6 84,6.8 C58,6 36,7.4 22,5.8 Z"/>
      <path class="snow-cap-crest" d="M108,2 C134,0.5 160,1.4 178,3.4 C154,2.6 128,2.8 108,2 Z"/>
      <ellipse class="snow-cap-speck" cx="234" cy="11.2" rx="7.5" ry="1.5"/>
    </svg>`,
    `<svg viewBox="0 0 400 18" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path class="snow-cap-shadow" d="M10,7.2 C38,2 72,1.6 106,5.6 C128,8.2 158,6.6 180,6 C206,5.4 234,1.6 268,3.4 C298,5 320,7.8 348,4.8 C368,2.6 382,4.4 394,7.2 C380,11.2 352,10.6 324,9.6 C296,8.6 272,11.8 240,9.6 C212,7.6 186,10.8 156,9.8 C126,8.8 100,11.4 66,9.6 C42,8.2 20,10.2 10,7.2 Z"/>
      <path class="snow-cap-base" d="M10,5.8 C38,0.8 72,0.4 106,4.4 C128,6.8 158,5.4 180,4.8 C206,4.2 234,0.6 268,2.4 C298,3.8 320,6.4 348,3.6 C368,1.6 382,3.4 394,6 C380,9.6 352,9 324,8.2 C296,7.2 272,10.2 240,8.2 C212,6.4 186,9.2 156,8.4 C126,7.4 100,9.8 66,8.2 C42,6.8 20,8.6 10,5.8 Z"/>
      <path class="snow-cap-body" d="M14,5.4 C40,1.2 72,0.8 104,4.4 C126,6.4 156,5.2 178,4.6 C204,4 232,1 266,2.6 C296,4 318,6.2 346,3.8 C366,2 380,3.6 390,5.8 C376,8 350,7.6 322,7 C294,6.4 272,8.2 240,7 C212,5.6 186,7.6 156,7 C126,6.4 100,8 68,7 C44,6 24,7.2 14,5.4 Z"/>
      <path class="snow-cap-crest" d="M40,2 C62,0.8 84,1.6 98,3.4 C78,2.6 56,2.8 40,2 Z M234,2.2 C258,1 284,1.8 300,3.6 C278,2.8 254,2.8 234,2.2 Z"/>
      <ellipse class="snow-cap-speck" cx="358" cy="10.8" rx="6" ry="1.4"/>
    </svg>`,
    `<svg viewBox="0 0 400 18" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path class="snow-cap-shadow" d="M24,7.4 C56,3.6 88,6.2 124,4.2 C154,2.6 182,1 214,3.8 C240,6.2 268,7.2 300,3.8 C326,1.4 352,2.8 384,6.8 C370,11 338,10.6 308,9.6 C276,9 250,11.6 216,9.4 C184,7.6 156,11 122,9.8 C90,8.6 56,11 24,7.4 Z"/>
      <path class="snow-cap-base" d="M24,6 C56,2.4 88,4.8 124,3 C154,1.4 182,0 214,2.6 C240,4.8 268,5.8 300,2.6 C326,0.4 352,1.6 384,5.4 C370,9.2 338,8.8 308,8 C276,7.4 250,9.8 216,8 C184,6.4 156,9.4 122,8.2 C90,7.2 56,9.2 24,6 Z"/>
      <path class="snow-cap-body" d="M28,5.6 C58,2.6 88,4.8 124,3 C154,1.6 182,0.4 212,2.6 C238,4.6 266,5.6 298,2.8 C324,0.8 350,2 380,5.2 C366,7.6 336,7.4 306,6.8 C274,6.4 250,8 216,6.8 C184,5.6 156,7.8 122,7 C90,6.2 58,7.6 28,5.6 Z"/>
      <path class="snow-cap-crest" d="M160,1.8 C184,0.6 204,1.4 218,3 C198,2.4 176,2.4 160,1.8 Z"/>
      <ellipse class="snow-cap-speck" cx="92" cy="11" rx="6" ry="1.4"/>
    </svg>`,
    `<svg viewBox="0 0 400 18" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path class="snow-cap-shadow" d="M12,7.2 C48,0.8 92,0.4 134,5.8 C164,8.6 196,6.4 226,6.2 C258,6 288,3.2 320,4.4 C346,5.4 368,2.4 390,6.8 C374,10.6 346,9.6 316,9.2 C284,8.8 256,11 222,9.4 C190,8 162,11.4 128,9.8 C92,8.2 52,11.2 12,7.2 Z"/>
      <path class="snow-cap-base" d="M12,5.8 C48,-0.2 92,-0.6 134,4.6 C164,7.2 196,5.2 226,5 C258,4.8 288,2.2 320,3.2 C346,4.2 368,1.4 390,5.6 C374,9 346,8.2 316,7.8 C284,7.4 256,9.4 222,8 C190,6.8 162,9.8 128,8.4 C92,6.8 52,9.6 12,5.8 Z"/>
      <path class="snow-cap-body" d="M16,5.4 C50,0.4 92,0 132,4.6 C162,6.8 194,5 224,4.8 C256,4.6 286,2.4 318,3.4 C344,4.2 366,1.8 386,5.4 C370,7.6 344,7.2 314,6.8 C282,6.4 256,7.8 222,6.8 C190,5.8 162,8 128,7 C92,5.8 54,7.8 16,5.4 Z"/>
      <path class="snow-cap-crest" d="M54,1.2 C82,0.2 108,1.4 124,3.4 C98,2.4 74,2.4 54,1.2 Z"/>
      <ellipse class="snow-cap-speck" cx="288" cy="10.8" rx="6.5" ry="1.4"/>
    </svg>`,
    `<svg viewBox="0 0 400 18" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path class="snow-cap-shadow" d="M22,7.6 C44,5 68,6.8 94,5.4 C122,3.8 148,5.8 178,3.6 C210,1.2 248,0.4 286,4.2 C314,7 344,3 382,6.6 C366,10.8 336,11.2 304,9.6 C272,8 242,11.6 208,9.8 C176,8.2 146,11.2 114,9.6 C82,8 50,10.4 22,7.6 Z"/>
      <path class="snow-cap-base" d="M22,6.2 C44,3.8 68,5.6 94,4.2 C122,2.8 148,4.6 178,2.6 C210,0.2 248,-0.6 286,3 C314,5.6 344,2 382,5.4 C366,9.2 336,9.6 304,8.2 C272,6.8 242,10 208,8.4 C176,7 146,9.6 114,8.2 C82,6.8 50,8.8 22,6.2 Z"/>
      <path class="snow-cap-body" d="M26,5.8 C46,3.8 70,5.2 94,4.2 C122,2.8 148,4.4 178,2.6 C210,0.6 246,0 284,3.2 C312,5.4 342,2.4 378,5.2 C362,7.8 334,8 304,7 C272,5.8 242,8.2 208,7 C176,6 146,8 114,7 C82,5.8 52,7.4 26,5.8 Z"/>
      <path class="snow-cap-crest" d="M214,1.2 C242,0.2 266,1 282,2.8 C258,2 234,2.2 214,1.2 Z"/>
      <ellipse class="snow-cap-speck" cx="136" cy="11.2" rx="5.5" ry="1.3"/>
    </svg>`,
    `<svg viewBox="0 0 400 18" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path class="snow-cap-shadow" d="M16,7.6 C42,3.4 74,2.2 104,5.6 C128,8.2 152,2.6 184,2.2 C216,1.8 242,6.8 272,5.8 C302,4.8 330,1.2 364,3.4 C378,4.4 388,5.8 392,7.4 C376,11 346,10.6 318,9.4 C288,8.2 260,11.6 228,9.6 C198,7.8 170,11.2 138,9.6 C106,8 72,11.4 38,9.6 Z"/>
      <path class="snow-cap-base" d="M16,6.2 C42,2.2 74,1 104,4.4 C128,6.8 152,1.4 184,1 C216,0.6 242,5.6 272,4.6 C302,3.6 330,0.2 364,2.2 C378,3.2 388,4.6 392,6 C376,9.4 346,9 318,8 C288,6.8 260,10 228,8.2 C198,6.6 170,9.6 138,8.2 C106,6.8 72,9.8 38,8.2 Z"/>
      <path class="snow-cap-body" d="M20,5.8 C44,2.4 74,1.4 102,4.4 C126,6.4 152,1.8 184,1.4 C214,1 240,5.4 270,4.6 C300,3.8 328,0.8 362,2.6 C374,3.4 384,4.6 388,5.8 C372,8 344,7.6 316,6.8 C286,5.8 260,8.2 228,7 C198,5.8 170,8 138,7 C106,5.8 74,8 40,6.8 Z"/>
      <path class="snow-cap-crest" d="M160,1.8 C184,0.8 206,1.4 220,3.2 C198,2.4 176,2.4 160,1.8 Z M326,1.6 C348,0.6 368,1.6 380,3.4 C360,2.6 342,2.4 326,1.6 Z"/>
      <ellipse class="snow-cap-speck" cx="256" cy="11.2" rx="6" ry="1.4"/>
    </svg>`,
    `<svg viewBox="0 0 400 18" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
      <path class="snow-cap-shadow" d="M10,7.6 C34,5.4 58,2 88,2.4 C118,2.8 140,7.2 170,6.8 C200,6.4 228,3.6 258,4.6 C288,5.6 318,0.8 352,2.4 C372,3.4 384,5.6 392,7.2 C376,11.2 348,10.4 320,9.6 C290,8.6 262,11.4 232,9.8 C202,8.2 172,11.4 142,9.8 C110,8.2 78,11.2 46,9.4 Z"/>
      <path class="snow-cap-base" d="M10,6.2 C34,4.2 58,0.8 88,1.2 C118,1.6 140,5.8 170,5.4 C200,5 228,2.4 258,3.4 C288,4.4 318,-0.2 352,1.2 C372,2.2 384,4.4 392,6 C376,9.6 348,8.8 320,8.2 C290,7.2 262,9.8 232,8.4 C202,7 172,9.8 142,8.4 C110,7 78,9.6 46,8 Z"/>
      <path class="snow-cap-body" d="M14,5.8 C36,4.2 60,1.2 88,1.6 C116,2 140,5.4 168,5.2 C198,4.8 226,2.6 256,3.4 C286,4.2 316,0.4 350,1.6 C368,2.4 380,4.4 388,5.8 C372,8 346,7.6 318,7 C288,6.2 262,8.2 232,7 C202,5.8 172,8.2 142,7 C110,5.8 80,7.8 48,6.8 Z"/>
      <path class="snow-cap-crest" d="M64,1.8 C84,1 106,1.6 118,3.4 C98,2.6 78,2.6 64,1.8 Z M318,1.2 C342,0.4 362,1.2 376,3 C354,2.2 334,2 318,1.2 Z"/>
      <ellipse class="snow-cap-speck" cx="182" cy="11.2" rx="6.5" ry="1.4"/>
    </svg>`,
  ];

  const CARD_SELECTORS = [
    ".plan-bubble",
    ".summary-card",
    ".ai-daily-card",
    ".calendar-board",
    ".day-detail-panel",
    ".note-editor-card",
    ".note-card",
    ".holiday-card",
    ".settings-card",
  ].join(", ");

  let _snowLoopId = null;
  let _snowCleanup = null;
  let _garlandCleanup = null;
  let _cardObservers = [];
  let _isActive = false;

  function isNewYearSeason(now = new Date()) {
    const m = now.getMonth() + 1;
    const d = now.getDate();
    return (m === 11 && d >= 20) || m === 12 || (m === 1 && d <= 5);
  }

  function isPreviewEnabled() {
    try {
      return sessionStorage.getItem(PREVIEW_KEY) === "1";
    } catch {
      return false;
    }
  }

  function _escape(str) {
    if (typeof escapeHtml === "function") return escapeHtml(str);
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  // Sabit, deterministik FNV-1a hash — aynı kart her zaman aynı kar şeklini alır
  function _hashKey(str) {
    let h = 2166136261;
    const s = String(str || "aurora");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function _resolveCardSnowKey(card, fallbackIndex) {
    if (card.dataset && card.dataset.snowKey) return card.dataset.snowKey;
    if (card.id) return card.id;
    const heading = card.querySelector("h2, h3, .note-card-title, .holiday-card-title, .settings-label, .card-title");
    if (heading && heading.textContent.trim()) {
      return `${card.className}|${heading.textContent.trim()}`;
    }
    return `${card.className}|${fallbackIndex}`;
  }

  /* --- 0. Sürekli Aktif Kuzey Işıkları Perdesi --- */
  function mountAuroraGlow() {
    if (document.getElementById("seasonalAuroraTopGlow")) return;
    const glow = document.createElement("div");
    glow.id = "seasonalAuroraTopGlow";
    glow.setAttribute("aria-hidden", "true");
    document.body.prepend(glow);
  }

  function _isPerfLite() {
    return (
      document.documentElement.classList.contains("perf-lite") ||
      Boolean(window.AuroraPerf && window.AuroraPerf.isLite)
    );
  }

  function _isSwitchingView() {
    return (
      document.documentElement.classList.contains("is-switching-view") ||
      Boolean(window.AuroraPerf && window.AuroraPerf.isSwitchingView)
    );
  }

  // 8 kar birikintisi SVG şablonunu 1 kez parse edip cloneNode ile hızlı kopyala
  let _snowCapTemplates = null;
  function _getSnowCapTemplate(variantIdx) {
    if (!_snowCapTemplates) {
      _snowCapTemplates = SNOW_DRIFT_VARIANTS.map((svgHtml) => {
        const tpl = document.createElement("template");
        tpl.innerHTML = svgHtml.trim();
        return tpl;
      });
    }
    return _snowCapTemplates[variantIdx % _snowCapTemplates.length];
  }

  /* --- 1. Sol Menü Tam Boy Dolgun Çam Çelengi (Tek Canvas + Hafif LED Katmanı) --- */
  function mountSidebarGarland() {
    const sidebar = document.querySelector(".sidebar");
    if (!sidebar || document.getElementById("seasonalGarland")) return;

    const wrap = document.createElement("div");
    wrap.id = "seasonalGarland";
    wrap.className = "seasonal-sidebar-garland";
    wrap.setAttribute("aria-hidden", "true");
    sidebar.appendChild(wrap);

    const rand = (seed) => {
      const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
      return x - Math.floor(x);
    };

    function drawPineSprig(ctx, x, y, angleRad, length, colorMain, colorTip, hasFrost) {
      const cos = Math.cos(angleRad);
      const sin = Math.sin(angleRad);
      const ex = x + cos * length;
      const ey = y + sin * length;

      ctx.lineCap = "round";
      ctx.strokeStyle = colorMain;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      const pairs = Math.max(4, Math.round(length / 2.6));
      const spread = 0.62;
      const a1 = angleRad + spread;
      const a2 = angleRad - spread;
      const c1 = Math.cos(a1);
      const s1 = Math.sin(a1);
      const c2 = Math.cos(a2);
      const s2 = Math.sin(a2);

      ctx.lineWidth = 1.05;
      ctx.strokeStyle = colorMain;
      ctx.beginPath();
      let switchedToTip = false;
      for (let k = 1; k <= pairs; k++) {
        const t = k / (pairs + 0.5);
        if (!switchedToTip && t > 0.68) {
          ctx.stroke();
          ctx.strokeStyle = colorTip;
          ctx.beginPath();
          switchedToTip = true;
        }
        const bx = x + cos * (length * t);
        const by = y + sin * (length * t);
        const nLen = (1 - t * 0.42) * 5.6;
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + c1 * nLen, by + s1 * nLen);
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + c2 * nLen, by + s2 * nLen);
      }
      ctx.stroke();

      if (hasFrost) {
        ctx.save();
        ctx.globalAlpha = 0.58;
        ctx.strokeStyle = "#E0F2FE";
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(x + cos * (length * 0.72), y + sin * (length * 0.72));
        ctx.lineTo(ex, ey);
        ctx.stroke();
        ctx.restore();
      }
    }

    const BAUBLE_PALETTES = {
      orbRuby: ["#FB7185", "#BE123C", "#7F1028", "#3F0714"],
      orbGold: ["#FEF3C7", "#D9A441", "#8C5E1A", "#4A300B"],
      orbAurora: ["#EDE9FE", "#9A8FE3", "#5B4FA8", "#2D255E"],
    };

    function drawBauble(ctx, cx, cy, r, paletteKey) {
      const stops = BAUBLE_PALETTES[paletteKey] || BAUBLE_PALETTES.orbGold;
      ctx.save();

      // Gölge
      ctx.fillStyle = "rgba(5,8,16,0.38)";
      ctx.beginPath();
      ctx.ellipse(cx + 0.8, cy + 1.4, r * 0.96, r * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();

      // Altın ip
      ctx.strokeStyle = "rgba(212,175,55,0.75)";
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r - 4.2);
      ctx.lineTo(cx, cy - r - 0.8);
      ctx.stroke();

      // Metal kapak
      const capGrad = ctx.createLinearGradient(cx - 1.7, 0, cx + 1.7, 0);
      capGrad.addColorStop(0, "#8C5E1A");
      capGrad.addColorStop(0.5, "#FDE68A");
      capGrad.addColorStop(1, "#784E14");
      ctx.fillStyle = capGrad;
      ctx.fillRect(cx - 1.7, cy - r - 1.5, 3.4, 2.4);

      // Cam küre
      const grad = ctx.createRadialGradient(
        cx - r * 0.32, cy - r * 0.44, r * 0.08,
        cx, cy, r * 1.1
      );
      grad.addColorStop(0, stops[0]);
      grad.addColorStop(0.34, stops[1]);
      grad.addColorStop(0.76, stops[2]);
      grad.addColorStop(1, stops[3]);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      // Parlaklık yansıması
      ctx.fillStyle = "rgba(255,255,255,0.78)";
      ctx.beginPath();
      ctx.ellipse(cx - r * 0.34, cy - r * 0.34, r * 0.28, r * 0.17, (-32 * Math.PI) / 180, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(cx - r * 0.14, cy - r * 0.52, r * 0.08, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawVelvetBow(ctx, cx, cy, tiltDeg, scale = 1) {
      ctx.save();
      ctx.translate(cx, cy);
      if (scale !== 1) ctx.scale(scale, scale);
      ctx.rotate((tiltDeg * Math.PI) / 180);

      // Gölge
      ctx.fillStyle = "rgba(8,10,18,0.34)";
      ctx.beginPath();
      ctx.ellipse(0, 2.5, 12, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      const tailGrad = ctx.createLinearGradient(0, 1, 0, 17);
      tailGrad.addColorStop(0, "#7F1028");
      tailGrad.addColorStop(0.55, "#A61835");
      tailGrad.addColorStop(1, "#5C091B");
      ctx.fillStyle = tailGrad;

      ctx.beginPath();
      ctx.moveTo(-2.2, 1.2);
      ctx.bezierCurveTo(-4.2, 7.5, -7.8, 12.2, -9.4, 16.4);
      ctx.lineTo(-5.2, 14.4);
      ctx.lineTo(-2.4, 17);
      ctx.bezierCurveTo(-1.4, 12.2, -0.5, 7, 0.2, 1.8);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(2.2, 1.2);
      ctx.bezierCurveTo(4.8, 7.2, 8.2, 11.4, 10.6, 15.2);
      ctx.lineTo(6.4, 13.8);
      ctx.lineTo(4.2, 16.4);
      ctx.bezierCurveTo(2.6, 11.8, 1.2, 6.8, -0.2, 1.8);
      ctx.closePath();
      ctx.fill();

      const bowGrad = ctx.createLinearGradient(-15, -7, 15, 6);
      bowGrad.addColorStop(0, "#B91C3B");
      bowGrad.addColorStop(0.5, "#88132B");
      bowGrad.addColorStop(1, "#500717");
      ctx.fillStyle = bowGrad;

      ctx.beginPath();
      ctx.moveTo(-1.5, 0);
      ctx.bezierCurveTo(-7.5, -7.2, -15.4, -5.8, -14.8, 0.4);
      ctx.bezierCurveTo(-14.2, 5.4, -7, 5, -1.5, 1.2);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(1.5, 0);
      ctx.bezierCurveTo(7.5, -7.2, 15.4, -5.8, 14.8, 0.4);
      ctx.bezierCurveTo(14.2, 5.4, 7, 5, 1.5, 1.2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(45,4,14,0.42)";
      ctx.beginPath();
      ctx.moveTo(-2.2, 0.4);
      ctx.bezierCurveTo(-6.5, -2.2, -10.8, -1.6, -11.4, 0.8);
      ctx.bezierCurveTo(-9.2, 1.6, -5.5, 1.8, -2.2, 0.8);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(2.2, 0.4);
      ctx.bezierCurveTo(6.5, -2.2, 10.8, -1.6, 11.4, 0.8);
      ctx.bezierCurveTo(9.2, 1.6, 5.5, 1.8, 2.2, 0.8);
      ctx.closePath();
      ctx.fill();

      const knotGrad = ctx.createLinearGradient(-3, -3, 3, 3);
      knotGrad.addColorStop(0, "#D12446");
      knotGrad.addColorStop(1, "#6B0C20");
      ctx.fillStyle = knotGrad;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(-3.1, -2.8, 6.2, 5.6, 2.2) : ctx.rect(-3.1, -2.8, 6.2, 5.6);
      ctx.fill();

      ctx.fillStyle = "rgba(253,164,175,0.34)";
      ctx.beginPath();
      ctx.ellipse(-0.8, -1, 1.6, 0.9, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    function drawStaticLed(ctx, lx, ly, haloR, coreR, isCool) {
      const grad = ctx.createRadialGradient(lx, ly, 0, lx, ly, haloR);
      if (isCool) {
        grad.addColorStop(0, "rgba(255,255,255,0.95)");
        grad.addColorStop(0.28, "rgba(186,230,253,0.68)");
        grad.addColorStop(0.6, "rgba(142,132,216,0.2)");
        grad.addColorStop(1, "rgba(142,132,216,0)");
      } else {
        grad.addColorStop(0, "rgba(255,255,255,0.98)");
        grad.addColorStop(0.25, "rgba(254,240,138,0.84)");
        grad.addColorStop(0.58, "rgba(245,158,11,0.3)");
        grad.addColorStop(1, "rgba(245,158,11,0)");
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(lx, ly, haloR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#FFFDF2";
      ctx.beginPath();
      ctx.arc(lx, ly, coreR, 0, Math.PI * 2);
      ctx.fill();
    }

    function drawPolyline(ctx, pts, color, width, alpha = 1) {
      if (!pts.length) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0], pts[i][1]);
      }
      ctx.stroke();
      ctx.restore();
    }

    function buildLedOverlaySvg(w, h, ledSpecs) {
      const circles = ledSpecs
        .map(
          (l) =>
            `<circle class="seasonal-led ${l.cls}" cx="${l.x.toFixed(1)}" cy="${l.y.toFixed(1)}" r="${l.haloR}" fill="url(#${l.isCool ? "flIce" : "flWarm"})"/>` +
            `<circle class="seasonal-led ${l.cls}" cx="${l.x.toFixed(1)}" cy="${l.y.toFixed(1)}" r="${l.coreR}" fill="#FFFDF2"/>`
        )
        .join("");
      return `
        <svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="flWarm">
              <stop offset="0%" stop-color="#FFFFFF" stop-opacity="1"/>
              <stop offset="25%" stop-color="#FEF08A" stop-opacity="0.86"/>
              <stop offset="58%" stop-color="#F59E0B" stop-opacity="0.3"/>
              <stop offset="100%" stop-color="#F59E0B" stop-opacity="0"/>
            </radialGradient>
            <radialGradient id="flIce">
              <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.98"/>
              <stop offset="28%" stop-color="#BAE6FD" stop-opacity="0.72"/>
              <stop offset="60%" stop-color="#8E84D8" stop-opacity="0.22"/>
              <stop offset="100%" stop-color="#8E84D8" stop-opacity="0"/>
            </radialGradient>
          </defs>
          ${circles}
        </svg>
      `;
    }

    let lastLayoutSig = "";

    function renderGarland() {
      const isMobile = Boolean(window.matchMedia && window.matchMedia("(max-width: 768px)").matches);
      const isLite = _isPerfLite();
      const reducedMotion = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      const staticLeds = isLite || reducedMotion;
      const dpr = isLite ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);

      const w = isMobile
        ? Math.max(Math.round(sidebar.clientWidth || window.innerWidth || 390), 280)
        : 56;
      const h = isMobile
        ? 24
        : Math.max(Math.round(sidebar.clientHeight || window.innerHeight || 800), 420);

      const sig = `${isMobile ? "m" : "d"}|${w}|${h}|${staticLeds ? 1 : 0}`;
      if (sig === lastLayoutSig) return;
      lastLayoutSig = sig;

      const canvas = document.createElement("canvas");
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.display = "block";
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const ledSpecs = [];

      if (isMobile) {
        const centerY = 12.5;
        const stepPx = 11;
        const steps = Math.max(Math.floor(w / stepPx), 26);
        const spinePts = [];
        const wirePts = [];

        for (let i = 0; i <= steps; i++) {
          const x = (i / steps) * w;
          const sway = Math.sin(x / 52) * 1.4 + Math.cos(x / 115) * 0.6;
          const cy = centerY + sway;
          spinePts.push([x, cy]);
          wirePts.push([x, cy + Math.sin(x / 30 + 0.6) * 3.8]);
        }

        drawPolyline(ctx, spinePts, "rgba(6,14,12,0.42)", 6.5);
        drawPolyline(ctx, spinePts, "#11362A", 2.6);

        for (let i = 0; i < steps; i++) {
          const [cx, cy] = spinePts[i];
          const r1 = rand(i * 3 + 11);
          const r2 = rand(i * 3 + 12);
          const topAng = -Math.PI / 2 + (r1 - 0.5) * 0.85;
          const botAng = Math.PI / 2 + (r2 - 0.5) * 0.85;
          drawPineSprig(ctx, cx, cy - 0.6, topAng, 5.8 + r1 * 2.8, "#0E3026", "#164A39", false);
          drawPineSprig(ctx, cx + 2, cy + 0.6, botAng, 5.6 + r2 * 2.6, "#0E3026", "#164A39", false);
        }

        for (let i = 0; i < steps; i++) {
          const [cx, cy] = spinePts[i];
          const r1 = rand(i * 3 + 11);
          const r2 = rand(i * 3 + 12);
          const r3 = rand(i * 3 + 13);
          const topAng = -Math.PI / 2 + (r1 - 0.5) * 0.85;
          const botAng = Math.PI / 2 + (r2 - 0.5) * 0.85;
          drawPineSprig(ctx, cx + 1, cy - 0.3, topAng + 0.25, 4.6 + r2 * 2.2, "#174B3A", "#256D55", i % 7 === 0);
          drawPineSprig(ctx, cx + 3, cy + 0.3, botAng - 0.25, 4.4 + r3 * 2.0, "#174B3A", "#256D55", i % 7 === 4);
        }

        drawPolyline(ctx, wirePts, "#D4AF37", 0.45, 0.32);

        for (let i = 0; i < steps; i += 2) {
          const [cx, cy] = spinePts[i];
          const r1 = rand(i * 3 + 11);
          const r3 = rand(i * 3 + 13);
          const frontAng = i % 4 === 0 ? -0.55 - r1 * 0.35 : 0.55 + r3 * 0.35;
          drawPineSprig(ctx, cx, cy, frontAng, 4.2 + r3 * 1.8, "#22654F", "#388C71", false);
        }

        const baubleGrads = ["orbRuby", "orbGold", "orbAurora", "orbGold"];
        let bIdx = 0;
        for (let x = 36; x < w - 32; x += 92) {
          const spineI = Math.min(Math.floor(x / stepPx), spinePts.length - 1);
          const [, cy] = spinePts[spineI];
          const side = bIdx % 2 === 0 ? 1 : -1;
          const by = cy + side * (2.6 + rand(bIdx * 7 + 3) * 1.4);
          const br = 2.9 + rand(bIdx * 11 + 1) * 0.65;
          drawBauble(ctx, x, by, br, baubleGrads[bIdx % baubleGrads.length]);
          bIdx++;
        }

        const bowCount = w >= 460 ? 2 : 1;
        for (let b = 0; b < bowCount; b++) {
          const bx = bowCount === 1 ? w * 0.5 : (b === 0 ? w * 0.28 : w * 0.72);
          const spineI = Math.min(Math.floor(bx / stepPx), spinePts.length - 1);
          const [, cy] = spinePts[spineI];
          drawVelvetBow(ctx, bx, cy, b % 2 === 0 ? -5 : 5, 0.42);
        }

        let lIdx = 0;
        for (let x = 18; x < w - 14; x += 36) {
          const spineI = Math.min(Math.floor(x / stepPx), spinePts.length - 1);
          const [, cy] = spinePts[spineI];
          const lx = x + (rand(lIdx * 13 + 2) - 0.5) * 6;
          const ly = cy + (rand(lIdx * 17 + 7) - 0.5) * 7.5;
          const isCool = lIdx % 5 === 4;
          const haloR = isCool ? 5.2 : 6;
          if (staticLeds) {
            drawStaticLed(ctx, lx, ly, haloR, 1.35, isCool);
          } else {
            ledSpecs.push({ x: lx, y: ly, haloR, coreR: 1.35, isCool, cls: `led-${(lIdx % 5) + 1}` });
          }
          lIdx++;
        }
      } else {
        const centerX = 28;
        const stepPx = 11;
        const steps = Math.max(Math.floor(h / stepPx), 36);
        const spinePts = [];
        const wirePts = [];

        for (let i = 0; i <= steps; i++) {
          const y = (i / steps) * h;
          const sway = Math.sin(y / 66) * 3.2 + Math.cos(y / 145) * 1.4;
          const cx = centerX + sway;
          spinePts.push([cx, y]);
          wirePts.push([cx + Math.sin(y / 38 + 0.8) * 9.5, y]);
        }

        drawPolyline(ctx, spinePts, "rgba(6,14,12,0.52)", 14);
        drawPolyline(ctx, spinePts, "#11362A", 5.5);

        for (let i = 0; i < steps; i++) {
          const [cx, cy] = spinePts[i];
          const r1 = rand(i * 3 + 1);
          const r2 = rand(i * 3 + 2);
          const backAngL = Math.PI - (0.35 + r1 * 0.65);
          const backAngR = 0.35 + r2 * 0.65;
          drawPineSprig(ctx, cx - 1.5, cy, backAngL, 14 + r1 * 7.5, "#0E3026", "#164A39", false);
          drawPineSprig(ctx, cx + 1.5, cy + 3, backAngR, 14 + r2 * 7.5, "#0E3026", "#164A39", false);
        }

        for (let i = 0; i < steps; i++) {
          const [cx, cy] = spinePts[i];
          const r2 = rand(i * 3 + 2);
          const r3 = rand(i * 3 + 3);
          const midAngL = Math.PI - (0.55 + r2 * 0.55);
          const midAngR = 0.55 + r3 * 0.55;
          drawPineSprig(ctx, cx - 0.8, cy + 2, midAngL, 11.5 + r2 * 6, "#174B3A", "#256D55", i % 6 === 0);
          drawPineSprig(ctx, cx + 0.8, cy + 4, midAngR, 11.5 + r3 * 6, "#174B3A", "#256D55", i % 6 === 3);
        }

        drawPolyline(ctx, wirePts, "#D4AF37", 0.55, 0.34);

        for (let i = 0; i < steps; i += 2) {
          const [cx, cy] = spinePts[i];
          const r1 = rand(i * 3 + 1);
          const r3 = rand(i * 3 + 3);
          const side = i % 4 === 0 ? 1 : -1;
          const frontAng = side > 0 ? (0.8 + r1 * 0.48) : (Math.PI - (0.8 + r1 * 0.48));
          drawPineSprig(ctx, cx, cy + 1, frontAng, 9 + r3 * 5, "#22654F", "#388C71", i % 8 === 0);
        }

        const baubleGrads = ["orbRuby", "orbGold", "orbRuby", "orbAurora", "orbGold"];
        let bIdx = 0;
        for (let y = 52; y < h - 38; y += 108) {
          const spineI = Math.min(Math.floor(y / stepPx), spinePts.length - 1);
          const [cx] = spinePts[spineI];
          const side = bIdx % 2 === 0 ? 1 : -1;
          const bx = cx + side * (7.5 + rand(bIdx * 7 + 5) * 4.5);
          const br = 6.2 + rand(bIdx * 11 + 2) * 1.4;
          drawBauble(ctx, bx, y, br, baubleGrads[bIdx % baubleGrads.length]);
          bIdx++;
        }

        let bowIdx = 0;
        for (let y = 112; y < h - 75; y += 305) {
          const spineI = Math.min(Math.floor(y / stepPx), spinePts.length - 1);
          const [cx] = spinePts[spineI];
          const tilt = bowIdx % 2 === 0 ? -9 : 8;
          const bx = cx + (bowIdx % 2 === 0 ? -2.5 : 2.5);
          drawVelvetBow(ctx, bx, y, tilt, 1);
          bowIdx++;
        }

        let lIdx = 0;
        for (let y = 26; y < h - 18; y += 44) {
          const spineI = Math.min(Math.floor(y / stepPx), spinePts.length - 1);
          const [cx] = spinePts[spineI];
          const lx = cx + (rand(lIdx * 13 + 4) - 0.5) * 20;
          const ly = y + (rand(lIdx * 17 + 9) - 0.5) * 10;
          const isCool = lIdx % 7 === 6;
          const haloR = isCool ? 8.5 : 10.5;
          if (staticLeds) {
            drawStaticLed(ctx, lx, ly, haloR, 2.1, isCool);
          } else {
            ledSpecs.push({ x: lx, y: ly, haloR, coreR: 2.1, isCool, cls: `led-${(lIdx % 5) + 1}` });
          }
          lIdx++;
        }
      }

      wrap.innerHTML = "";
      wrap.appendChild(canvas);
      if (!staticLeds && ledSpecs.length) {
        wrap.insertAdjacentHTML("beforeend", buildLedOverlaySvg(w, h, ledSpecs));
      }
    }

    renderGarland();
    let timer = null;
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(renderGarland, 180);
    };
    window.addEventListener("resize", onResize, { passive: true });
    window.addEventListener("aurora:perfchange", renderGarland);
    _garlandCleanup = () => {
      clearTimeout(timer);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("aurora:perfchange", renderGarland);
      wrap.remove();
    };
  }

  /* --- 2. Kartların Üstüne Kimliğe Bağlı Sabit Doğal Kar Birikintileri --- */
  function decorateCardsWithSnow(root = document) {
    if (!_isActive || !root || !root.querySelectorAll) return;
    const targets = root.querySelectorAll(CARD_SELECTORS);
    targets.forEach((card, idx) => {
      if (card.querySelector(":scope > .seasonal-snow-cap")) return;
      const key = _resolveCardSnowKey(card, idx);
      const variantIdx = _hashKey(key) % SNOW_DRIFT_VARIANTS.length;
      const cap = document.createElement("span");
      cap.className = "seasonal-snow-cap";
      cap.setAttribute("aria-hidden", "true");
      cap.appendChild(_getSnowCapTemplate(variantIdx).content.cloneNode(true));
      card.prepend(cap);
    });
  }

  function observeDynamicCards() {
    disconnectCardObservers();
    const hostIds = ["homeAiContainer", "notesGrid", "holidaysGrid"];
    hostIds.forEach((id) => {
      const host = document.getElementById(id);
      if (!host) return;
      let rafId = null;
      const obs = new MutationObserver((mutations) => {
        if (!_isActive) return;
        const hasRealChange = mutations.some((m) =>
          Array.from(m.addedNodes).some(
            (n) => n.nodeType === 1 && !n.classList.contains("seasonal-snow-cap")
          )
        );
        if (!hasRealChange || rafId) return;
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (_isActive) decorateCardsWithSnow(host);
        });
      });
      obs.observe(host, { childList: true, subtree: true });
      _cardObservers.push({
        disconnect() {
          if (rafId) cancelAnimationFrame(rafId);
          obs.disconnect();
        },
      });
    });
  }

  function disconnectCardObservers() {
    _cardObservers.forEach((obs) => obs.disconnect());
    _cardObservers = [];
  }

  function removeCardSnowCaps() {
    disconnectCardObservers();
    document.querySelectorAll(".seasonal-snow-cap").forEach((el) => el.remove());
  }

  /* --- 3. Offscreen Sprite'lı Derinlikli Kar & Buz Kristali Canvas'ı (30 FPS / GPU-suz Statik Kare) --- */
  function _makeSprite(size, drawFn) {
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d");
    drawFn(g, size / 2);
    return c;
  }

  function _buildSprites(rgb) {
    const soft = _makeSprite(24, (g, mid) => {
      const grad = g.createRadialGradient(mid, mid, 0, mid, mid, mid);
      grad.addColorStop(0, `rgba(${rgb}, 0.95)`);
      grad.addColorStop(0.45, `rgba(${rgb}, 0.42)`);
      grad.addColorStop(1, `rgba(${rgb}, 0)`);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(mid, mid, mid, 0, Math.PI * 2);
      g.fill();
    });

    const crystal = _makeSprite(28, (g, mid) => {
      g.translate(mid, mid);
      g.strokeStyle = `rgba(${rgb}, 0.92)`;
      g.lineWidth = 1.25;
      g.lineCap = "round";
      for (let i = 0; i < 6; i++) {
        g.save();
        g.rotate((i * Math.PI) / 3);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -10);
        g.moveTo(0, -5.5);
        g.lineTo(-2.6, -7.8);
        g.moveTo(0, -5.5);
        g.lineTo(2.6, -7.8);
        g.stroke();
        g.restore();
      }
      g.fillStyle = `rgba(${rgb}, 0.95)`;
      g.beginPath();
      g.arc(0, 0, 1.5, 0, Math.PI * 2);
      g.fill();
    });

    return { soft, crystal };
  }

  function mountSnowCanvas() {
    if (document.getElementById("seasonalSnowCanvas")) return;

    const stars = document.createElement("div");
    stars.id = "seasonalStarfield";
    stars.setAttribute("aria-hidden", "true");
    document.body.prepend(stars);

    const canvas = document.createElement("canvas");
    canvas.id = "seasonalSnowCanvas";
    canvas.setAttribute("aria-hidden", "true");
    document.body.prepend(canvas);

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const staticMode = reducedMotion || _isPerfLite();

    let width = 0;
    let height = 0;
    let resizeTimer = null;
    let targetMouseWind = 0;
    let currentMouseWind = 0;
    let isDarkTheme = document.documentElement.getAttribute("data-theme") === "dark";

    const spritesDark = _buildSprites("224, 244, 255");
    const spritesLight = _buildSprites("110, 152, 204");

    function resize() {
      width = window.innerWidth;
      height = window.innerHeight;
      // Arka plan yumuşak kar dokusu için 1x çözünürlük: Retina/HiDPI cihazlarda 4x daha az piksel yükü
      canvas.width = Math.max(1, Math.round(width));
      canvas.height = Math.max(1, Math.round(height));
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }

    resize();

    const flakes = [];
    const specs = staticMode
      ? [{ count: 14, layer: 0 }, { count: 9, layer: 1 }, { count: 4, layer: 2 }]
      : [{ count: 18, layer: 0 }, { count: 13, layer: 1 }, { count: 5, layer: 2 }];

    specs.forEach(({ count, layer }) => {
      for (let i = 0; i < count; i++) {
        flakes.push({
          layer,
          x: Math.random() * width,
          y: Math.random() * height,
          size: layer === 0 ? (3 + Math.random() * 3) : layer === 1 ? (6.5 + Math.random() * 5.5) : (10 + Math.random() * 6),
          vy: layer === 0 ? (0.18 + Math.random() * 0.2) : layer === 1 ? (0.34 + Math.random() * 0.3) : (0.28 + Math.random() * 0.24),
          vx: (Math.random() - 0.45) * 0.16,
          phase: Math.random() * Math.PI * 2,
          sway: layer === 0 ? 0.14 : layer === 1 ? 0.28 : 0.36,
          alpha: layer === 0 ? (0.26 + Math.random() * 0.25) : layer === 1 ? (0.32 + Math.random() * 0.3) : (0.22 + Math.random() * 0.24),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.012,
        });
      }
    });

    let windClock = 0;

    function renderFrame(animate = true, dtScale = 1) {
      ctx.clearRect(0, 0, width, height);
      const sprites = isDarkTheme ? spritesDark : spritesLight;

      if (animate) {
        windClock += 0.004 * dtScale;
        currentMouseWind += (targetMouseWind - currentMouseWind) * Math.min(1, 0.03 * dtScale);
      }
      const wind = Math.sin(windClock) * 0.14 + currentMouseWind;

      for (const f of flakes) {
        if (animate) {
          f.phase += (0.007 + f.layer * 0.002) * dtScale;
          f.y += f.vy * dtScale;
          f.x += (f.vx + wind + Math.sin(f.phase) * f.sway) * dtScale;
          f.rot += f.vrot * dtScale;

          if (f.y > height + 16) {
            f.y = -16;
            f.x = Math.random() * width;
          }
          if (f.x < -18) f.x = width + 18;
          if (f.x > width + 18) f.x = -18;
        }

        ctx.globalAlpha = f.alpha;
        if (f.layer === 2) {
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rot);
          ctx.drawImage(sprites.crystal, -f.size / 2, -f.size / 2, f.size, f.size);
          ctx.restore();
        } else {
          ctx.drawImage(sprites.soft, f.x - f.size / 2, f.y - f.size / 2, f.size, f.size);
        }
      }
      ctx.globalAlpha = 1;
    }

    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        resize();
        if (staticMode) renderFrame(false);
      }, 180);
    };

    const onMouseMove = (e) => {
      if (!width) return;
      targetMouseWind = ((e.clientX / width) - 0.5) * 0.32;
    };

    const themeObs = new MutationObserver(() => {
      const nextDark = document.documentElement.getAttribute("data-theme") === "dark";
      if (nextDark !== isDarkTheme) {
        isDarkTheme = nextDark;
        if (staticMode) renderFrame(false);
      }
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

    window.addEventListener("resize", onResize, { passive: true });
    if (!staticMode) {
      window.addEventListener("mousemove", onMouseMove, { passive: true });
    }

    // Masaüstünde ~24 FPS (web'de ~30 FPS) + uyku/sekme geçişinde 0% CPU duraklatma
    const isDesktopEnv = document.documentElement.classList.contains("desktop-app");
    const FRAME_INTERVAL_MS = isDesktopEnv ? 42 : 33;
    let lastTs = 0;

    function _isSleeping() {
      return document.hidden || document.documentElement.classList.contains("desktop-sleeping");
    }

    function loop(ts) {
      if (_isSleeping() || !_isActive || _isPerfLite()) {
        _snowLoopId = null;
        return;
      }
      _snowLoopId = requestAnimationFrame(loop);
      if (_isSwitchingView()) {
        lastTs = ts;
        return;
      }
      if (!lastTs) {
        lastTs = ts;
        renderFrame(true, 1);
        return;
      }
      const elapsed = ts - lastTs;
      if (elapsed < FRAME_INTERVAL_MS) return;
      lastTs = ts;
      const dtScale = Math.min(elapsed / 16.67, 3);
      renderFrame(true, dtScale);
    }

    const onWakeOrVis = () => {
      const isStaticNow = reducedMotion || _isPerfLite();
      if (isStaticNow) {
        if (_snowLoopId) {
          cancelAnimationFrame(_snowLoopId);
          _snowLoopId = null;
        }
        renderFrame(false);
        return;
      }
      if (!_isSleeping() && _isActive && !_snowLoopId) {
        lastTs = 0;
        _snowLoopId = requestAnimationFrame(loop);
      }
    };
    document.addEventListener("visibilitychange", onWakeOrVis);
    window.addEventListener("aurora:wake", onWakeOrVis);
    window.addEventListener("aurora:perfchange", onWakeOrVis);

    if (staticMode) {
      renderFrame(false);
    } else {
      _snowLoopId = requestAnimationFrame(loop);
    }

    _snowCleanup = () => {
      if (_snowLoopId) {
        cancelAnimationFrame(_snowLoopId);
        _snowLoopId = null;
      }
      clearTimeout(resizeTimer);
      themeObs.disconnect();
      window.removeEventListener("resize", onResize);
      if (!staticMode) {
        window.removeEventListener("mousemove", onMouseMove);
      }
      document.removeEventListener("visibilitychange", onWakeOrVis);
      window.removeEventListener("aurora:wake", onWakeOrVis);
      window.removeEventListener("aurora:perfchange", onWakeOrVis);
      canvas.remove();
      stars.remove();
    };
  }

  function unmountSeasonVisuals() {
    if (typeof _snowCleanup === "function") {
      _snowCleanup();
      _snowCleanup = null;
    }
    if (typeof _garlandCleanup === "function") {
      _garlandCleanup();
      _garlandCleanup = null;
    } else {
      document.getElementById("seasonalGarland")?.remove();
    }
    removeCardSnowCaps();
  }

  /* --- 4. Maskot SVG'leri --- */
  function getSnowmanSvg() {
    return `
      <svg class="snowglobe-svg" viewBox="0 0 72 72" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <radialGradient id="sgSky" cx="42%" cy="28%" r="72%">
            <stop offset="0%" stop-color="#1E3A5F" />
            <stop offset="55%" stop-color="#171E38" />
            <stop offset="100%" stop-color="#0D1124" />
          </radialGradient>
          <linearGradient id="sgAurora" x1="12" y1="10" x2="60" y2="28" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#2DD4BF" stop-opacity="0.6" />
            <stop offset="50%" stop-color="#8E84D8" stop-opacity="0.48" />
            <stop offset="100%" stop-color="#38BDF8" stop-opacity="0.54" />
          </linearGradient>
          <linearGradient id="sgBase" x1="18" y1="56" x2="54" y2="68" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#3B4058" />
            <stop offset="50%" stop-color="#232638" />
            <stop offset="100%" stop-color="#171926" />
          </linearGradient>
          <radialGradient id="sgGlass" cx="30%" cy="22%" r="70%">
            <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.34" />
            <stop offset="38%" stop-color="#BAE6FD" stop-opacity="0.06" />
            <stop offset="100%" stop-color="#0EA5E9" stop-opacity="0.16" />
          </radialGradient>
          <clipPath id="sgClip">
            <circle cx="36" cy="33" r="26.5" />
          </clipPath>
        </defs>

        <g clip-path="url(#sgClip)">
          <circle cx="36" cy="33" r="27" fill="url(#sgSky)" />
          <path d="M8 20 Q24 10 38 18 T65 14 L65 26 Q42 30 28 22 T8 28 Z" fill="url(#sgAurora)" />
          <ellipse cx="36" cy="57" rx="30" ry="12" fill="#E6F2FC" />
          <ellipse cx="36" cy="59" rx="28" ry="10" fill="#FFFFFF" />

          <path d="M25 41 L17 36 M19 37.5 L16 33.5" stroke="#8B5E3C" stroke-width="1.8" stroke-linecap="round" />
          <g class="snowman-arm-right">
            <path d="M47 41 L55 34.5 M52.5 36.5 L55.5 31.5" stroke="#8B5E3C" stroke-width="1.8" stroke-linecap="round" />
          </g>
          <circle cx="36" cy="45.5" r="10.5" fill="#F8FBFF" stroke="#CBD5E1" stroke-width="1" />
          <circle cx="36" cy="43" r="1.25" fill="#334155" />
          <circle cx="36" cy="47.5" r="1.25" fill="#334155" />
          <path d="M28.5 36.2 Q36 39.2 43.5 36.2" stroke="#E11D48" stroke-width="3.4" stroke-linecap="round" />
          <path d="M39.5 37 L41.5 45" stroke="#FB7185" stroke-width="2.7" stroke-linecap="round" />
          <circle cx="36" cy="29.5" r="8" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1" />
          <circle cx="32" cy="31.5" r="1.4" fill="#FDA4AF" opacity="0.7" />
          <circle cx="40" cy="31.5" r="1.4" fill="#FDA4AF" opacity="0.7" />
          <circle cx="33.4" cy="28.3" r="1.15" fill="#1E293B" />
          <circle cx="38.6" cy="28.3" r="1.15" fill="#1E293B" />
          <path d="M33.4 33 Q36 35 38.6 33" stroke="#334155" stroke-width="1.1" stroke-linecap="round" fill="none" />
          <path d="M36 30 L42 31.1 L36 31.9 Z" fill="#F97316" />
          <g class="snowman-hat">
            <rect x="27.5" y="21.2" width="17" height="2.4" rx="1.2" fill="#1E293B" />
            <rect x="30.5" y="14.6" width="11" height="7.4" rx="2" fill="#1E293B" />
            <rect x="30.5" y="19.3" width="11" height="1.8" fill="#8E84D8" />
            <circle cx="39.8" cy="19.6" r="1.4" fill="#EF4444" />
          </g>

          <circle class="globe-flake gf-1" cx="20" cy="18" r="1.2" fill="#FFFFFF" />
          <circle class="globe-flake gf-2" cx="48" cy="16" r="1.4" fill="#E0F2FE" />
          <circle class="globe-flake gf-3" cx="27" cy="14" r="1" fill="#FFFFFF" />
          <circle class="globe-flake gf-4" cx="53" cy="24" r="1.1" fill="#E0F2FE" />
          <circle class="globe-flake gf-5" cx="16" cy="28" r="1.3" fill="#FFFFFF" />
          <circle class="globe-flake gf-6" cx="42" cy="12" r="1" fill="#FFFFFF" />
        </g>

        <circle cx="36" cy="33" r="26.5" fill="url(#sgGlass)" stroke="rgba(186,230,253,0.58)" stroke-width="1.4" />
        <path d="M18 22 A21 21 0 0 1 32 10.5" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" opacity="0.52" />
        <path d="M21 56.5 Q36 59.5 51 56.5 L54 64.5 Q36 68 18 64.5 Z" fill="url(#sgBase)" stroke="rgba(179,170,238,0.42)" stroke-width="1" />
        <path d="M23.5 58.6 Q36 61 48.5 58.6" stroke="#FDE68A" stroke-width="1.1" stroke-linecap="round" opacity="0.65" />
      </svg>
    `;
  }

  function getAuroraStarSvg() {
    return `
      <svg class="aurora-star-svg" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <defs>
          <linearGradient id="auroraStarGrad" x1="12" y1="8" x2="54" y2="56" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stop-color="#38BDF8" />
            <stop offset="50%" stop-color="#8E84D8" />
            <stop offset="100%" stop-color="#C084FC" />
          </linearGradient>
        </defs>
        <g class="aurora-star-ring">
          <circle cx="32" cy="32" r="24" stroke="url(#auroraStarGrad)" stroke-width="1.3" stroke-dasharray="4 7" opacity="0.55" />
          <circle cx="53" cy="20" r="2.2" fill="#67E8F9" />
          <circle cx="12" cy="44" r="1.8" fill="#C084FC" />
        </g>
        <g class="aurora-star-core">
          <path
            d="M32 10 L36.8 26.2 L53 31 L36.8 35.8 L32 52 L27.2 35.8 L11 31 L27.2 26.2 Z"
            fill="url(#auroraStarGrad)"
          />
          <circle cx="32" cy="31" r="4.2" fill="#FFFFFF" opacity="0.88" />
        </g>
      </svg>
    `;
  }

  /* --- 5. Etkileşimli Maskot & Aurora AI Sohbet Penceresi --- */
  const CHAT_MEMORY_KEY = "auroraChatHistory";
  const CHAT_MEMORY_LIMIT = 16;

  const ChatWidget = {
    isOpen: false,
    isSending: false,
    history: [],
    seasonalActive: false,
    quipIndex: 0,

    _loadSessionHistory() {
      try {
        const raw = sessionStorage.getItem(CHAT_MEMORY_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return parsed
          .filter((t) => t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string")
          .slice(-CHAT_MEMORY_LIMIT);
      } catch {
        return [];
      }
    },

    _saveSessionHistory() {
      try {
        sessionStorage.setItem(CHAT_MEMORY_KEY, JSON.stringify(this.history.slice(-CHAT_MEMORY_LIMIT)));
      } catch (_) {}
    },

    _clearSessionHistory() {
      this.history = [];
      try {
        sessionStorage.removeItem(CHAT_MEMORY_KEY);
      } catch (_) {}
    },

    mount(seasonalActive) {
      this.seasonalActive = seasonalActive;
      if (document.getElementById("auroraMascotWrap")) {
        this.updateVisualMode(seasonalActive);
        return;
      }

      const wrap = document.createElement("div");
      wrap.id = "auroraMascotWrap";
      wrap.className = "aurora-mascot-wrap";

      const quips = seasonalActive ? SNOWMAN_QUIPS : STAR_QUIPS;
      const bubble = document.createElement("div");
      bubble.id = "auroraMascotBubble";
      bubble.className = "aurora-mascot-bubble";
      bubble.textContent = quips[0];

      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "auroraMascotBtn";
      btn.className = "aurora-mascot-btn";
      btn.setAttribute("aria-label", "Kişisel Asistanınız");
      btn.setAttribute("aria-expanded", "false");
      btn.innerHTML = seasonalActive ? getSnowmanSvg() : getAuroraStarSvg();

      wrap.append(bubble, btn);
      document.body.appendChild(wrap);

      const panel = document.createElement("section");
      panel.id = "auroraChatPanel";
      panel.className = "aurora-chat-panel is-hidden";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-label", "Aurora AI Sohbet");

      const avatarMini = seasonalActive ? "☃️" : "✦";

      panel.innerHTML = `
        <header class="aurora-chat-header">
          <div class="aurora-chat-title-group">
            <span class="aurora-chat-avatar" id="auroraChatAvatar" aria-hidden="true">${avatarMini}</span>
            <div class="aurora-chat-title-wrap">
              <strong class="aurora-chat-title">Aurora AI Sohbet</strong>
              <span class="aurora-chat-subtitle">Kişisel Asistanınız</span>
            </div>
          </div>
          <div class="aurora-chat-header-actions">
            <button type="button" class="icon-action-btn" id="auroraChatClearBtn" title="Sohbeti Temizle" aria-label="Sohbeti Temizle">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path></svg>
            </button>
            <button type="button" class="icon-action-btn" id="auroraChatCloseBtn" title="Kapat" aria-label="Kapat">✕</button>
          </div>
        </header>
        <div class="aurora-chat-messages" id="auroraChatMessages"></div>
        <div class="aurora-chat-starters" id="auroraChatStarters">
          <button type="button" class="aurora-chat-starter-chip" data-chat-prompt="Bugün neye odaklanmalıyım?">Bugün neye odaklanayım?</button>
          <button type="button" class="aurora-chat-starter-chip" data-chat-prompt="Bu haftaki yoğunluğum nasıl görünüyor?">Bu haftam nasıl?</button>
          <button type="button" class="aurora-chat-starter-chip" data-chat-prompt="Bugüne 45 dakikalık bir odaklanma bloğu planla">Odak bloğu ekle</button>
        </div>
        <form class="aurora-chat-form" id="auroraChatForm">
          <textarea id="auroraChatInput" class="aurora-chat-input" rows="1" placeholder="Bir şey sor veya takvime plan ekle..."></textarea>
          <button type="submit" class="aurora-chat-send-btn" id="auroraChatSendBtn" aria-label="Gönder" title="Gönder">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="22" y1="2" x2="11" y2="13"></line>
              <polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>
            </svg>
          </button>
        </form>
      `;
      document.body.appendChild(panel);

      this._restoreOrWelcome();
      this._bindEvents(btn, bubble, panel);
    },

    updateVisualMode(seasonalActive) {
      this.seasonalActive = seasonalActive;
      const btn = document.getElementById("auroraMascotBtn");
      const bubble = document.getElementById("auroraMascotBubble");
      const avatar = document.getElementById("auroraChatAvatar");
      const quips = seasonalActive ? SNOWMAN_QUIPS : STAR_QUIPS;
      if (btn) btn.innerHTML = seasonalActive ? getSnowmanSvg() : getAuroraStarSvg();
      if (bubble) bubble.textContent = quips[0];
      if (avatar) avatar.textContent = seasonalActive ? "☃️" : "✦";
    },

    _restoreOrWelcome() {
      const saved = this._loadSessionHistory();
      if (!saved.length) {
        this.history = [];
        this._renderWelcome();
        return;
      }
      this.history = saved;
      const box = document.getElementById("auroraChatMessages");
      const starters = document.getElementById("auroraChatStarters");
      if (box) box.innerHTML = "";
      if (starters) starters.classList.add("is-hidden");
      saved.forEach((turn) => {
        this._appendMessage(turn.role, turn.content, Array.isArray(turn.actions) ? turn.actions : []);
      });
    },

    _renderWelcome() {
      const box = document.getElementById("auroraChatMessages");
      const starters = document.getElementById("auroraChatStarters");
      if (!box) return;
      const name = typeof DataStore !== "undefined" ? (DataStore.getUserSettings()?.name || "").trim() : "";
      const greet = name ? `Merhaba ${name}! ` : "Merhaba! ";
      const welcome = `${greet}Ben kişisel asistanınız Aurora. Bugünkü planlarını sorabilir, yeni etkinlik hazırlatabilir veya iptal olanları sildirebilirsin.`;
      box.innerHTML = `<div class="aurora-chat-msg is-assistant">${_escape(welcome)}</div>`;
      if (starters) starters.classList.remove("is-hidden");
    },

    _bindEvents(btn, bubble, panel) {
      btn.addEventListener("mouseenter", () => {
        const quips = this.seasonalActive ? SNOWMAN_QUIPS : STAR_QUIPS;
        this.quipIndex = (this.quipIndex + 1) % quips.length;
        bubble.textContent = quips[this.quipIndex];
      });

      btn.addEventListener("click", () => {
        btn.classList.remove("is-hopping");
        void btn.offsetWidth;
        btn.classList.add("is-hopping");
        this.toggle();
      });

      document.getElementById("auroraChatCloseBtn")?.addEventListener("click", () => this.close());
      document.getElementById("auroraChatClearBtn")?.addEventListener("click", () => {
        this._clearSessionHistory();
        this._renderWelcome();
      });

      panel.querySelectorAll("[data-chat-prompt]").forEach((chip) => {
        chip.addEventListener("click", () => {
          const text = chip.getAttribute("data-chat-prompt") || "";
          if (text) this.sendMessage(text);
        });
      });

      const input = document.getElementById("auroraChatInput");
      const form = document.getElementById("auroraChatForm");

      input?.addEventListener("input", () => {
        input.style.height = "auto";
        input.style.height = `${Math.min(input.scrollHeight, 96)}px`;
      });

      input?.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          form?.requestSubmit();
        }
      });

      form?.addEventListener("submit", (e) => {
        e.preventDefault();
        const text = (input?.value || "").trim();
        if (!text) return;
        if (input) {
          input.value = "";
          input.style.height = "auto";
        }
        this.sendMessage(text);
      });

      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && this.isOpen) {
          this.close();
        }
      });
    },

    toggle() {
      if (this.isOpen) this.close();
      else this.open();
    },

    open() {
      const panel = document.getElementById("auroraChatPanel");
      const wrap = document.getElementById("auroraMascotWrap");
      const btn = document.getElementById("auroraMascotBtn");
      if (!panel) return;
      this.isOpen = true;
      panel.classList.remove("is-hidden");
      wrap?.classList.add("is-chat-open");
      btn?.setAttribute("aria-expanded", "true");
      requestAnimationFrame(() => document.getElementById("auroraChatInput")?.focus());
    },

    close() {
      const panel = document.getElementById("auroraChatPanel");
      const wrap = document.getElementById("auroraMascotWrap");
      const btn = document.getElementById("auroraMascotBtn");
      if (!panel) return;
      this.isOpen = false;
      panel.classList.add("is-hidden");
      wrap?.classList.remove("is-chat-open");
      btn?.setAttribute("aria-expanded", "false");
    },

    _appendMessage(role, text, actions = []) {
      const box = document.getElementById("auroraChatMessages");
      if (!box) return;

      const msgEl = document.createElement("div");
      msgEl.className = `aurora-chat-msg ${role === "user" ? "is-user" : "is-assistant"}`;
      msgEl.textContent = text;

      if (role === "assistant" && Array.isArray(actions) && actions.length) {
        const actionsWrap = document.createElement("div");
        actionsWrap.className = "aurora-chat-msg-actions";

        const pendingAdds = [];
        const pendingDeletes = [];
        let allAddBtn = null;
        let allDeleteBtn = null;

        const updateAllAddBtnState = () => {
          if (!allAddBtn) return;
          const remaining = pendingAdds.filter((p) => !p.added).length;
          if (remaining === 0) {
            allAddBtn.textContent = "✓ Tümü Eklendi";
            allAddBtn.classList.remove("is-primary");
            allAddBtn.classList.add("is-done");
            allAddBtn.disabled = true;
          } else {
            allAddBtn.textContent = `+ Tümünü Ekle (${remaining})`;
          }
        };

        const updateAllDeleteBtnState = () => {
          if (!allDeleteBtn) return;
          const remaining = pendingDeletes.filter((p) => !p.deleted).length;
          if (remaining === 0) {
            allDeleteBtn.textContent = "✓ Tümü Silindi";
            allDeleteBtn.classList.remove("is-danger-solid");
            allDeleteBtn.classList.add("is-done");
            allDeleteBtn.disabled = true;
          } else {
            allDeleteBtn.textContent = `✕ Tümünü Sil (${remaining})`;
          }
        };

        const resolveDeleteTarget = (act) => {
          if (typeof DataStore === "undefined") return null;
          if (act.itemId) {
            const direct = DataStore.getItemById(act.itemId);
            if (direct) return direct;
          }
          if (typeof AIEngine !== "undefined" && AIEngine._findMatchingExistingItem) {
            return AIEngine._findMatchingExistingItem(act);
          }
          return null;
        };

        const deleteSingleAction = (entry, silent = false) => {
          if (entry.deleted) return false;
          const target = resolveDeleteTarget(entry.act);
          if (!target) {
            entry.deleted = true;
            entry.btn.textContent = "✓ Silindi";
            entry.btn.classList.remove("is-danger");
            entry.btn.classList.add("is-done");
            entry.btn.disabled = true;
            updateAllDeleteBtnState();
            return false;
          }
          const ok = DataStore.deleteItem(target.id);
          if (ok) {
            entry.deleted = true;
            entry.btn.textContent = "✓ Silindi";
            entry.btn.classList.remove("is-danger");
            entry.btn.classList.add("is-done");
            entry.btn.disabled = true;
            if (!silent && typeof Toast !== "undefined") {
              Toast.show(`"${target.title}" silindi`);
            }
            updateAllDeleteBtnState();
            return true;
          }
          return false;
        };

        const addSingleAction = (entry, silent = false) => {
          if (entry.added) return false;
          const act = entry.act;
          const b = entry.btn;
          const label = entry.label;

          const liveExisting =
            typeof AIEngine !== "undefined" && AIEngine._findMatchingExistingItem
              ? AIEngine._findMatchingExistingItem(act)
              : null;

          if (liveExisting) {
            if (!silent) {
              if (liveExisting.date && typeof CalendarView !== "undefined") {
                CalendarView.focusDate(liveExisting.date);
                Router.navigate("calendar");
              }
              if (typeof Toast !== "undefined") Toast.show("Kayıt zaten mevcut — takvimde açıldı");
            }
            return false;
          }

          if (typeof DataStore !== "undefined") {
            const priority = [0, 1, 2, 3].includes(Number(act.priority)) ? Number(act.priority) : 0;
            const tags = typeof normalizeAITags === "function" ? normalizeAITags(act.tags, act.type || "event") : ["plan"];
            DataStore.createItem({
              type: act.type === "note" ? "note" : "event",
              title: act.title || label,
              content: act.content || "",
              date: act.date || DateUtils.toLocalDateStr(),
              time: act.time || "",
              tags,
              priority,
              shortLabel: act.shortLabel || "",
              source: "ai_chat",
            });
            entry.added = true;
            b.textContent = "✓ Eklendi";
            b.classList.add("is-done");
            b.disabled = true;
            if (!silent && typeof Toast !== "undefined") {
              Toast.show(`"${act.title || label}" Takvim'e eklendi`);
            }
            updateAllAddBtnState();
            return true;
          }
          return false;
        };

        actions.forEach((act) => {
          if (act && act.op === "delete") {
            const target = resolveDeleteTarget(act);
            const b = document.createElement("button");
            b.type = "button";
            const label = act.label || (target ? `${target.title}${target.date ? ` (${DateUtils.formatFriendlyTurkish(target.date)})` : ""}` : (act.title || "Kaydı Sil"));
            if (!target) {
              b.className = "aurora-chat-action-btn is-done";
              b.textContent = `✓ Silindi (${label})`;
              b.disabled = true;
              actionsWrap.appendChild(b);
              return;
            }
            b.className = "aurora-chat-action-btn is-danger";
            b.textContent = `✕ ${label}`;
            b.title = `${target.date ? DateUtils.formatShortTurkish(target.date) + " • " : ""}${target.title} kaydını sil`;

            const entry = { act, btn: b, label, deleted: false };
            pendingDeletes.push(entry);
            b.addEventListener("click", () => deleteSingleAction(entry, false));
            actionsWrap.appendChild(b);
            return;
          }

          const existing =
            typeof AIEngine !== "undefined" && AIEngine._findMatchingExistingItem
              ? AIEngine._findMatchingExistingItem(act)
              : null;
          const b = document.createElement("button");
          b.type = "button";
          b.className = "aurora-chat-action-btn";
          const label = act.label || act.title || "Takvime Ekle";
          b.textContent = existing ? `↗ ${label}` : `+ ${label}`;
          b.title = existing ? "Bu kayıt zaten takvimde — açmak için tıkla" : `${act.date || ""} ${act.time || ""}`.trim();

          const entry = { act, btn: b, label, added: Boolean(existing) };
          if (!existing) pendingAdds.push(entry);

          b.addEventListener("click", () => addSingleAction(entry, false));
          actionsWrap.appendChild(b);
        });

        if (pendingDeletes.length >= 2) {
          allDeleteBtn = document.createElement("button");
          allDeleteBtn.type = "button";
          allDeleteBtn.className = "aurora-chat-action-btn is-danger-solid";
          allDeleteBtn.textContent = `✕ Tümünü Sil (${pendingDeletes.length})`;
          allDeleteBtn.addEventListener("click", () => {
            let count = 0;
            pendingDeletes.forEach((entry) => {
              if (deleteSingleAction(entry, true)) count++;
            });
            updateAllDeleteBtnState();
            if (count > 0 && typeof Toast !== "undefined") {
              Toast.show(`${count} kayıt takvimden silindi`);
            }
          });
          actionsWrap.prepend(allDeleteBtn);
        }

        if (pendingAdds.length >= 2) {
          allAddBtn = document.createElement("button");
          allAddBtn.type = "button";
          allAddBtn.className = "aurora-chat-action-btn is-primary";
          allAddBtn.textContent = `+ Tümünü Ekle (${pendingAdds.length})`;
          allAddBtn.addEventListener("click", () => {
            let count = 0;
            pendingAdds.forEach((entry) => {
              if (addSingleAction(entry, true)) count++;
            });
            updateAllAddBtnState();
            if (count > 0 && typeof Toast !== "undefined") {
              Toast.show(`${count} kayıt Takvim'e eklendi`);
            }
          });
          actionsWrap.prepend(allAddBtn);
        }

        msgEl.appendChild(actionsWrap);
      }

      box.appendChild(msgEl);
      box.scrollTop = box.scrollHeight;
    },

    async sendMessage(text) {
      if (this.isSending) return;
      this.isSending = true;

      const sendBtn = document.getElementById("auroraChatSendBtn");
      const starters = document.getElementById("auroraChatStarters");
      const box = document.getElementById("auroraChatMessages");
      if (sendBtn) sendBtn.disabled = true;
      if (starters) starters.classList.add("is-hidden");

      this._appendMessage("user", text);

      const typingEl = document.createElement("div");
      typingEl.className = "aurora-chat-msg is-assistant";
      typingEl.innerHTML = `<span class="aurora-typing-dots"><span></span><span></span><span></span></span>`;
      if (box) {
        box.appendChild(typingEl);
        box.scrollTop = box.scrollHeight;
      }

      const historyPayload = this.history.slice(-10).map((t) => ({ role: t.role, content: t.content }));
      this.history.push({ role: "user", content: text });
      this._saveSessionHistory();

      try {
        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message: text,
            history: historyPayload,
          }),
        });
        const data = await res.json();
        typingEl.remove();

        const reply = data && data.reply ? String(data.reply) : "Bir yanıt oluşturulamadı.";
        const actions = Array.isArray(data?.actions) ? data.actions : [];
        this.history.push({ role: "assistant", content: reply, actions });
        this._saveSessionHistory();
        this._appendMessage("assistant", reply, actions);
      } catch (_) {
        typingEl.remove();
        this._appendMessage("assistant", "Yerel sunucuya ulaşılamadı. Sunucunun (server.py) çalıştığından emin olup tekrar dener misin?");
      } finally {
        this.isSending = false;
        if (sendBtn) sendBtn.disabled = false;
        document.getElementById("auroraChatInput")?.focus();
      }
    },
  };

  function applySeasonState(active) {
    mountAuroraGlow();
    _isActive = Boolean(active);
    if (_isActive) {
      document.body.classList.add("season-newyear");
      mountSnowCanvas();
      mountSidebarGarland();
      const activePanel = document.querySelector(".view.is-active");
      decorateCardsWithSnow(activePanel || document);
      const deferRest = () => {
        if (_isActive) decorateCardsWithSnow(document);
      };
      if (typeof requestIdleCallback === "function") {
        requestIdleCallback(deferRest, { timeout: 600 });
      } else {
        setTimeout(deferRest, 180);
      }
      observeDynamicCards();
    } else {
      document.body.classList.remove("season-newyear");
      unmountSeasonVisuals();
    }
    ChatWidget.mount(_isActive);
    syncPreviewButton();
  }

  function syncPreviewButton() {
    const btn = document.getElementById("seasonalPreviewBtn");
    if (!btn) return;
    if (isNewYearSeason(new Date())) {
      btn.textContent = "Sezon Aktif";
      btn.disabled = true;
      btn.classList.add("is-active");
      return;
    }
    const preview = isPreviewEnabled();
    btn.disabled = false;
    btn.textContent = preview ? "Önizlemeyi Kapat" : "Önizle";
    btn.classList.toggle("is-active", preview);
  }

  function bindPreviewButton() {
    const btn = document.getElementById("seasonalPreviewBtn");
    if (!btn || btn.dataset.bound === "1") return;
    btn.dataset.bound = "1";
    btn.addEventListener("click", () => {
      if (isNewYearSeason(new Date())) return;
      const next = !isPreviewEnabled();
      try {
        if (next) sessionStorage.setItem(PREVIEW_KEY, "1");
        else sessionStorage.removeItem(PREVIEW_KEY);
      } catch (_) {}
      applySeasonState(next);
      if (typeof Toast !== "undefined") {
        Toast.show(next ? "Kış teması önizlemesi açıldı ❄️" : "Kış teması önizlemesi kapatıldı");
      }
    });
  }

  function init() {
    mountAuroraGlow();
    const active = isNewYearSeason(new Date()) || isPreviewEnabled();
    applySeasonState(active);
    bindPreviewButton();
  }

  return { init, isNewYearSeason, applySeasonState, decorateCardsWithSnow, ChatWidget };
})();

document.addEventListener("DOMContentLoaded", () => {
  try {
    SeasonalAtmosphere.init();
  } catch (e) {
    console.error("[INIT ERROR] SeasonalAtmosphere:", e);
  }
});