/**
 * Aurora — Sürekli Kuzey Işıkları, Kış / Yılbaşı Atmosferi
 * - Panorama gece kutup ışıklarını, gündüz göldeki yansımaları izler.
 * - Her kart kendi kimliğine (item.id / başlık hash) bağlı sabit, benzersiz kar şekline sahiptir.
 */

const SeasonalAtmosphere = (() => {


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
    ".holiday-card",
    ".settings-card",
  ].join(", ");

  let _snowCleanup = null;
  let _garlandCleanup = null;
  let _cardObservers = [];
  let _isActive = false;

  function isNewYearSeason(now = new Date()) {
    const m = now.getMonth() + 1;
    const d = now.getDate();
    return (m === 11 && d >= 20) || m === 12 || (m === 1 && d <= 5);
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

  // All coordinates refer to the panorama, including when most of it is
  // cropped off a narrow display. Only opacity changes after a theme loads.
  const unit = n => Math.max(0, Math.min(1, n));

  function sceneTextures(photo, night) {
    const sample = document.createElement("canvas");
    const h = sample.height = _isPerfLite() ? 192 : 320;
    const w = sample.width = Math.round(h * photo.naturalWidth / photo.naturalHeight);
    const ctx = sample.getContext("2d", {willReadFrequently:true});
    if (!ctx) return null;
    ctx.drawImage(photo, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const frames = Array.from({length:3}, () => ctx.createImageData(w,h));
    // Split the light along each fold. Adjacent phases crossfade, so a crest
    // travels through the surrounding rays without shifting the landscape.
    function light(i, phase, r, g, b, strength) {
      const base = Math.floor(phase);
      const mix = phase - base;
      for (let n=0; n<2; n++) {
        const a = frames[(base+n)%3].data;
        a[i]=r; a[i+1]=g; a[i+2]=b;
        a[i+3]=strength * (n ? mix : 1-mix);
      }
    }
    for (let y=0; y<h; y++) {
      const v = y/h;
      if (night && v < .59) {
        const fade = unit((.59-v)/.17);
        for (let x=0; x<w; x++) {
          const i = (y*w+x)*4;
          const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
          // Trace the actual emerald bands and their cooler fringes. Reject
          // neutral snow, unlit sky and the blue rock faces below the arcs.
          const arc = unit((g-r-22)/76) * unit((g-b+28)/52) * unit((g-48)/92);
          if (!arc) continue;
          const u = x/w;
          const ray = u - v*(.045 + .035*Math.cos(u*11));
          const fold = ray*47 + Math.sin(ray*25)*1.8 + Math.sin(ray*91)*.4;
          const shafts = .71 + .15*Math.sin(ray*424) + .09*Math.cos(ray*177) + .05*Math.sin(ray*961);
          light(i,fold+6,66+g*.24,255,Math.max(187,b+47),172*arc*fade*shafts);
        }
      }
      if (v < .685) continue;
      // Perspective ripples below the far shore. Leave both rocky banks,
      // foreground ice and white snow untouched.
      const depth = (v-.685)/.315;
      const shore = unit(depth*12)*unit((1-depth)*10);
      const row = Math.sin(y*73.731)*1733;
      for (let x=Math.floor(.18*w); x<.78*w; x++) {
        const i=(y*w+x)*4, u=x/w;
        const r=pixels[i], g=pixels[i+1], b=pixels[i+2];
        const water = night ? unit((g-r-28)/85)*unit((g-b+23)/43)
          : unit((b-r-12)/42)*unit((g-92)/60)*unit((g-r)/23);
        if (!water) continue;
        const edge = unit((u-.18)/.13)*unit((.78-u-.11*depth)/.10);
        const wave = row + u*(230-143*depth);
        const glint = unit(.53*Math.cos(wave)+.34*Math.sin(wave*2.6)+.22*Math.cos(u*52-y*.43));
        if (!glint) continue;
        const phase = 8+depth*30+Math.sin(u*37+y*.08)+Math.sin(row);
        light(i,phase,night?81:248,255,night?214:255,
          (night?105:218)*water*shore*edge*glint*glint);
      }
    }
    return frames;
  }

  function mountAuroraGlow() {
    if (document.getElementById("seasonalAuroraTopGlow")) return;
    const sky = document.createElement("div");
    sky.id = "seasonalAuroraTopGlow";
    sky.setAttribute("aria-hidden","true");
    const layers = Array.from({length:3}, () => document.createElement("canvas"));
    sky.append(...layers);
    document.body.prepend(sky);
    const cache = new Map();
    let generation = 0;
    function syncLight() {
      const version = ++generation;
      const css = getComputedStyle(sky);
      const src = css.backgroundImage.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
      const position = css.backgroundPosition.split(",").pop().trim();
      const night = document.documentElement.dataset.theme === "dark";
      delete sky.dataset.light;
      if (!src) return;
      function show(frames) {
        if (!frames || version !== generation) return;
        layers.forEach((layer,i) => {
          layer.width = frames[i].width;
          layer.height = frames[i].height;
          layer.style.objectPosition = position;
          layer.getContext("2d")?.putImageData(frames[i],0,0);
        });
        sky.dataset.light = night ? "aurora" : "lake";
      }
      if (cache.has(src)) return show(cache.get(src));
      const photo = new Image();
      photo.onload = () => {
        if (version !== generation) return;
        try {
          const frames = sceneTextures(photo, night);
          if (frames) cache.set(src, frames);
          show(frames);
        } catch (error) {
          // A blocked canvas read must not break navigation or the photograph.
          console.warn("Aurora panorama", error);
        }
      };
      photo.src = src;
    }
    syncLight();
    window.addEventListener("aurora:perfchange", () => {
      cache.clear();
      syncLight();
    });
    new MutationObserver(syncLight).observe(document.documentElement,
      {attributes:true,attributeFilter:["data-theme"]});
  }

  function _isPerfLite() {
    return (
      document.documentElement.classList.contains("perf-lite") ||
      Boolean(window.AuroraPerf && window.AuroraPerf.isLite)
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

  /* --- 1. Sarmaşıklar, çam dalları ve sıcak ışıklar --- */
  function mountSidebarGarland() {
    const sidebar = document.querySelector(".sidebar, .site-nav");
    if (!sidebar || document.getElementById("seasonalGarland")) return;

    const wrap = document.createElement("div");
    wrap.id = "seasonalGarland";
    wrap.className = "seasonal-sidebar-garland";
    wrap.setAttribute("aria-hidden", "true");
    sidebar.appendChild(wrap);

    // The pendants hang from the viewport edge, independently of the foliage.
    const pendants = document.createElement("div");
    pendants.id = "winterPendants";
    pendants.setAttribute("aria-hidden","true");
    if (!sidebar.matches(".site-nav")) document.body.append(pendants);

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

    // Seeded, non-tiling botanical illustration. Only the two light layers animate.
    let painted = "";
    function renderGarland() {
      const w=wrap.clientWidth, h=wrap.clientHeight;
      if(!w || !h) return;
      const dpr=Math.min(_isPerfLite()?1:1.5,window.devicePixelRatio || 1);
      const key = [w, h, dpr, document.documentElement.dataset.theme].join("/");
      if (painted === key) return;
      const layers=Array.from({length:3},(_,i)=>{
        const c=document.createElement("canvas");
        if(i) c.className="starlight";
        c.width=Math.ceil(w*dpr); c.height=Math.ceil(h*dpr);
        const g=c.getContext("2d");
        if(g) {g.scale(dpr,dpr*h/60);g.lineCap="round";}
        return g;
      });
      if(layers.some(g=>!g)) return;
      const [ctx]=layers;
      const frost=document.documentElement.dataset.theme!=="dark";
      const needles=frost?["#ffffff","#dbedf8"]:["#398568","#195545"];
      const stems=frost?["#9cbdd4","#edf8ff","#ffe1ab"]:["#163d31","#436449","#d0a767"];
      const cones=frost?["#bad6e9","#fff","#d9eefa"]:["#b51939","#ff4250","#8e1325"];
      let seed=3707;
      const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      const curve=t=>29+3.1*Math.sin(16*t-.55)+2.7*Math.sin(29*t+.4)+1.5*Math.cos(7*t);
      const density=t=>.19+.8*Math.exp(-(((t-.04)/.107)**2))+.6*Math.exp(-(((t-.65)/.086)**2))+.82*Math.exp(-(((t-.94)/.09)**2))+.37*Math.exp(-(((t-.31)/.046)**2));
      const line=(x,y,x2,y2,width,color)=>{
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x2,y2);ctx.lineWidth=width;ctx.strokeStyle=color;ctx.stroke();
      };
      function sprig(x,y,theta,len) {
        ctx.save();ctx.translate(x,y);ctx.rotate(theta);
        line(0,0,len,0,.9,stems[0]);
        for(const side of [-1,1]){
          ctx.strokeStyle=needles[rnd()>.4?0:1];
          ctx.lineWidth=.78;ctx.beginPath();
          for(let j=0;j<13;j++){
            const u=j/14, l=(.22+rnd()*.26)*len;
            ctx.moveTo(u*len,0);ctx.quadraticCurveTo(u*len+2,side*l*.42,u*len+l*.74,side*l*(.69-u*.37));
          }
          ctx.stroke();
        }
        ctx.restore();
      }
      // Leave space at each edge for a tapered tip curling back into the foliage.
      const inset = Math.min(28, w * .063);
      for (const side of [1,-1]) {
        const start = side===1 ? inset : w-inset;
        const y0 = curve(start/w), radius = Math.min(12,inset*.53);
        const point = a => [start-side*radius*Math.sin(a), y0-8*(1-Math.cos(a))];
        let prev = point(0);
        for (let i=1;i<=24;i++) {
          const u=i/24, a=u*(side===1?3.7:3.98);
          const tip=point(a);
          line(...prev,...tip,2.5-1.9*u,stems[0]);
          if(i%2===0) {
            const along=Math.atan2(tip[1]-prev[1],tip[0]-prev[0]);
            sprig(...tip,along+(i%4 ? .48 : -.42), (1-u)*5+3);
          }
          prev=tip;
        }
        drawStaticLed(ctx,start-side*radius,y0-8,4,.94,false);
      }
      // Asymmetric swags with two fine winding stems and open spaces.
      for(let k=0;k<3;k++){
        ctx.beginPath();
        for(let x=inset;x<=w-inset;x+=2) {
          const taper=Math.min(1,(Math.min(x,w-x)-inset)/24);
          const y=curve(x/w)+taper*Math.sin(.024*x+k*2.4)*(k===2?5:3);
          if(x>inset) ctx.lineTo(x,y);else ctx.moveTo(x,y);
        }
        ctx.lineTo(w-inset,curve(1-inset/w));
        ctx.lineWidth=[2.8,1.2,.68][k];ctx.strokeStyle=stems[k];ctx.stroke();
      }
      for(let x=inset;x<w-inset;){
        const t=x/w, d=density(t), y=curve(t), dir=x<inset+26 ? 0 : x>w-inset-26 ? Math.PI : Math.sin(23*t+.7)>0?0:Math.PI;
        const angle=dir+(rnd()-.5)*1.05;
        if(rnd()<d+.17) sprig(x,y,angle,8+d*10+rnd()*5);
        if(rnd()<.8) {
          const a=dir+(rnd()>.48?1:-1)*(.34+rnd()*.65);
          sprig(x,y,a,6+d*7+rnd()*4);
        }
        if(rnd()<.095*d+.028) {
          for(let j=0;j<3;j++) {
            const bx=x+Math.cos(2.1*j)*2.6, by=y+Math.sin(2.1*j)*2.5;
            ctx.fillStyle=cones[j];
            ctx.beginPath();ctx.arc(bx,by,2.4,0,2*Math.PI);ctx.fill();
            ctx.fillStyle="#fff4db";ctx.fillRect(bx-1,by-1,.98,.98);
          }
        }
        x+=(2.8+rnd()*4.3)/(.63+d);
      }
      function star(x,y,r) {
        ctx.beginPath();
        for(let i=0;i<16;i++){
          const a=i*Math.PI/8-1.57,l=i%2?r*.45:r;
          ctx.lineTo(x+l*Math.cos(a),y+l*Math.sin(a));
        }
        ctx.closePath();ctx.fillStyle="#ffe9a0";ctx.fill();ctx.strokeStyle="#ab793c";ctx.lineWidth=.65;ctx.stroke();
        drawStaticLed(ctx,x,y,r*1.7,1,false);
      }
      const mobile=w<=768;
      const stars=mobile?[.12,.68]:[.064,.21,.456,.674,.94];
      stars.forEach((t,i)=>{
        const x=w*t,y=curve(t);
        const end=Math.min(47,y+3+rnd()*5);
        line(x,y,x,end,.7,"#f9cf7e");
        star(x,end,4.6);
        drawStaticLed(layers[1+i%2],x,end,13,1.3,false);
      });
      for(let x=inset;x<w-inset;x+=9+19*rnd()){
        const y=curve(x/w)+6*Math.sin(.024*x+4.8),size=3+4*rnd();
        drawStaticLed(ctx,x,y,size*.7,.95,false);
        drawStaticLed(layers[rnd()>.52?1:2],x,y,size*1.65,1.18,false);
        if(rnd()<.16) {
          line(x-3,y,x+3,y,.75,"#fffbd4");line(x,y-4,x,y+4,.65,"#fffbd4");
        }
      }
      wrap.replaceChildren(...layers.map(g=>g.canvas));
      painted = key;
      wrap.dataset.foliage = frost ? "frost" : "pine";
    }

    const paletteObserver = new MutationObserver(renderGarland);
    paletteObserver.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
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
      paletteObserver.disconnect();
      pendants.remove();
      wrap.remove();
    };
  }

  /* --- 2. Kartların Üstüne Kimliğe Bağlı Sabit Doğal Kar Birikintileri --- */
  // Ornament and card share a containing block so scrolling a panel cannot clip the artwork.
  const ornaments = new Map();
  let ornamentObserver;
  function positionOrnaments() {
    const positions = [];
    for (const [card, art] of ornaments) {
      if (!card.isConnected || card.parentElement !== art.parentElement) {
        ornamentObserver?.unobserve(card);
        art.remove();
        ornaments.delete(card);
        continue;
      }
      const width = card.offsetWidth;
      positions.push([art, width > 155, card.offsetLeft + width * .78, card.offsetTop]);
    }
    for (const [art, visible, x, y] of positions) {
      art.hidden = !visible;
      if (visible) art.style.transform = "translate(" + Math.round(x) + "px," + Math.round(y) + "px) translate(-50%,-100%)";
    }
  }
  function mountOrnament(card, kind) {
    if (ornaments.has(card)) return;
    const host = card.parentElement;
    const art = document.createElement("span");
    art.className = "winter-perch";
    art.dataset.ornament = kind;
    art.setAttribute("aria-hidden", "true");
    art.hidden = true;
    host.classList.add("winter-shelf");
    host.append(art);
    ornaments.set(card, art);
    ornamentObserver ||= new ResizeObserver(positionOrnaments);
    ornamentObserver.observe(host);
    for (const child of host.children) {
      if (!child.classList.contains("winter-perch")) ornamentObserver.observe(child);
    }
  }

  function decorateCardsWithSnow(root = document) {
    if (!_isActive || !root || !root.querySelectorAll) return;
    const targets = root.querySelectorAll(CARD_SELECTORS);
    targets.forEach((card, idx) => {
      if (card.closest("#aiHubPrefsBody") || card.querySelector(":scope > .seasonal-snow-cap")) return;
      const key = _resolveCardSnowKey(card, idx);
      const variantIdx = _hashKey(key) % SNOW_DRIFT_VARIANTS.length;
      const cap = document.createElement("span");
      cap.className = "seasonal-snow-cap";
      cap.setAttribute("aria-hidden", "true");
      cap.appendChild(_getSnowCapTemplate(variantIdx).content.cloneNode(true));
      card.prepend(cap);
      if (card.matches(".calendar-board, .day-detail-panel, .summary-card")) {
        mountOrnament(card, card.matches(".day-detail-panel") || card.previousElementSibling?.matches(".summary-card") ? "gifts" : "fox");
      }
    });
  }

  function observeDynamicCards() {
    disconnectCardObservers();
    const hostIds = ["homeAiContainer", "holidaysGrid"];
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
    ornamentObserver?.disconnect();
    ornaments.clear();
    document.querySelectorAll(".winter-perch").forEach(el => el.remove());
    document.querySelectorAll(".winter-shelf").forEach(el => el.classList.remove("winter-shelf"));
    document.querySelectorAll(".seasonal-snow-cap").forEach((el) => el.remove());
  }

  // Depth controls projected size, focal softness and apparent velocity together.
  // A few out-of-focus flakes pass in front of the sharp six-point crystals.
  const planes = [
    { depth:"far",   share:.43, size:[4,8],   fall:[104,74], sway:[3,7],   alpha:[.45,.73] },
    { depth:"mid",   share:.33, size:[9,14],  fall:[70,51],  sway:[7,15],  alpha:[.56,.81] },
    { depth:"near",  share:.18, size:[16,23], fall:[48,33],  sway:[14,26], alpha:[.68,.94] },
    { depth:"front", share:.06, size:[25,34], fall:[31,23],  sway:[22,36], alpha:[.31,.54] }
  ];

  function snowSprite(depth, variant, night) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = depth==="far" ? 16 : 64;
    const c = tile.getContext("2d");
    if (!c) return tile;
    c.scale(tile.width/64, tile.height/64);
    c.translate(32,32);
    c.rotate(variant*.34);
    const ice = night ? "169,225,255" : "52,120,175";
    // Bake the lens softness into these small textures, never blur moving layers.
    const glow = c.createRadialGradient(0,0,0,0,0,31);
    const soft = depth==="front" || depth==="far";
    glow.addColorStop(0,soft ? "#fff" : "#ffffff96");
    glow.addColorStop(.32,soft ? "#eefaffd9" : "#e2f8ff2b");
    glow.addColorStop(.59,"rgba("+ice+","+(soft ? .47 : .08)+")");
    glow.addColorStop(1,"rgba("+ice+",0)");
    c.fillStyle = glow;
    c.fillRect(-32,-32,64,64);
    if (depth==="far") return tile;
    c.lineCap = c.lineJoin = "round";
    c.beginPath();
    for (let i=0; i<6; i++) {
      c.rotate(Math.PI/3);
      const tip = variant===1 && i%2 ? 23 : 28;
      c.moveTo(0,0);
      c.lineTo(0,-tip);
      for (const sign of [-1,1]) {
        c.moveTo(0,-tip*.54);
        c.lineTo(sign*7,-tip*.8);
        if (variant!==1) {
          c.moveTo(0,-8);
          c.lineTo(sign*4,-12);
        }
      }
      if (variant===2) {
        c.moveTo(0,-9);
        c.lineTo(7.79,-4.5);
      }
    }
    if (depth==="front") {
      // Soft branching silhouette near the lens.
      for (const width of [13,9,5]) {
        c.lineWidth = width;
        c.strokeStyle = "rgba(245,252,255,.16)";
        c.stroke();
      }
    } else {
      c.lineWidth = depth==="mid" ? 6.2 : 4.8;
      c.strokeStyle = "rgba("+ice+","+(night ? .38 : .74)+")";
      c.stroke();
      c.lineWidth = depth==="mid" ? 3.7 : 2.7;
      c.strokeStyle = "#f8fdff";
      c.stroke();
    }
    return tile;
  }

  // On Retina WKWebView, independently animated layers behind moving glass
  // are costly. Bake distant flakes once, then move a few seamless strips via
  // Core Animation. No wheel callbacks, per-frame drawing or layout reads.
  function addSnowStrips(snow, plane, count, lite, strips) {
    const lanes = Math.min(count, lite ? 3 : 4);
    const phase = Math.random();
    for (let lane=0; lane<lanes; lane++) {
      const img = document.createElement("img");
      img.alt = "";
      img.draggable = false;
      img.dataset.depth = plane.depth;
      img.className = "mac-snow-strip";
      const crystals = [];
      for (let i=lane; i<count; i+=lanes) {
        crystals.push({x:Math.random(),y:(phase+i*.618034+Math.random()*.07)%1,
          variant:i%3,size:Math.random(),alpha:Math.random()});
      }
      img.dataset.flakes = String(crystals.length);
      const seconds = plane.fall[0]+(plane.fall[1]-plane.fall[0])*(lane+Math.random())/lanes;
      const sway = plane.sway[1]*(lane%2 ? 1 : -1);
      img.style.cssText = `left:${lane*100/lanes}%;width:${100/lanes}%;--fall:${seconds}s;
        --offset:-${seconds*Math.random()}s;--sway:${sway}px`;
      snow.append(img);
      strips.push({img,plane,crystals,lanes});
    }
  }

  function paintSnowStrips(strips,night) {
    const sprites = new Map();
    const sheet = document.createElement("canvas");
    // A single backing pixel per CSS pixel is enough for soft, distant ice.
    const scale = Math.min(1, 1680/innerWidth, 1100/innerHeight);
    for (const {img,plane,crystals,lanes} of strips) {
      const w = Math.max(1,Math.ceil(innerWidth*scale/lanes));
      const h = Math.max(1,Math.ceil(innerHeight*scale));
      sheet.width = w;
      sheet.height = h*2;
      const c = sheet.getContext("2d");
      if (!c) break;
      for (const flake of crystals) {
        const key = plane.depth+flake.variant;
        if (!sprites.has(key)) sprites.set(key,snowSprite(plane.depth,flake.variant,night));
        const size = scale*(plane.size[0]+flake.size*(plane.size[1]-plane.size[0]));
        const x = (w-size)*flake.x;
        const y = (h-size)*flake.y;
        c.globalAlpha = plane.alpha[0]+flake.alpha*(plane.alpha[1]-plane.alpha[0]);
        c.drawImage(sprites.get(key),x,y,size,size);
      }
      c.globalAlpha = 1;
      c.drawImage(sheet,0,0,w,h,0,h,w,h);
      img.src = sheet.toDataURL();
    }
    sheet.width = sheet.height = 0;
  }

  function mountSnowLayers() {
    if (_snowCleanup) return;
    const snow = document.createElement("div");
    snow.id = "seasonalStarfield";
    snow.setAttribute("aria-hidden","true");
    const lite = _isPerfLite();
    // WKWebView can reuse a handful of immutable image textures for the whole
    // field instead of keeping a separate drawing context for every particle.
    const shared = document.documentElement.classList.contains("platform-macos");
    // Bound concurrent Core Animation layers on Retina displays even at
    // wide window sizes. Never rebuild the field during a momentum scroll.
    const limit = shared ? (lite ? 36 : 56) : (lite ? 48 : 80);
    const budget = Math.min(limit, Math.max(30, Math.round(innerWidth/19)));
    const between = (low,high) => low + Math.random()*(high-low);
    const flakes = [];
    const strips = [];
    let remaining = budget;
    for (const plane of planes) {
      const count = plane.depth==="front" ? remaining : Math.round(budget*plane.share);
      remaining -= count;
      if (shared && (plane.depth==="far" || plane.depth==="mid")) {
        addSnowStrips(snow,plane,count,lite,strips);
        continue;
      }
      const start = Math.random();
      const phase = Math.random();
      for (let i=0; i<count; i++) {
        const flake = document.createElement(shared ? "img" : "canvas");
        if (shared) {
          flake.alt = "";
          flake.draggable = false;
        }
        flake.dataset.depth = plane.depth;
        flake.width = flake.height = plane.depth==="far" ? 16 : 64;
        const z = Math.random();
        const pick = ([a,b]) => a+(b-a)*z;
        const size = pick(plane.size);
        const fall = pick(plane.fall);
        // Stagger both axes independently. Larger flakes travel faster through
        // the same light crosswind and tumble at their own pace.
        const x = (start+(i+Math.random()*.72)/count)%1;
        const t = (phase + i*.618034 + Math.random()*.06)%1;
        const turn = between(120,410)*(Math.random()<.5 ? -1 : 1);
        const drift = pick(plane.sway);
        const alpha = between(...plane.alpha);
        flake.style.cssText = `width:${size}px;height:${size}px;left:${100*x}%;
          --rest:${100*t}%;--fall:${fall}s;--offset:-${fall*t}s;
          --turn:${turn}deg;--sway:min(${drift}px,2.5vh);--flutter:${between(9,19)}s;
          --alpha:${alpha};--carry:${between(1.6,2.9)*drift}px`;
        snow.append(flake);
        flakes.push({flake,variant:i%3});
      }
    }
    let lastNight, resizeTimer, paintedWidth, paintedHeight;
    function repaint() {
      if (!strips.length || !innerWidth || !innerHeight) return;
      paintedWidth = innerWidth;
      paintedHeight = innerHeight;
      paintSnowStrips(strips,lastNight);
    }
    function resize() {
      clearTimeout(resizeTimer);
      if (innerWidth!==paintedWidth || innerHeight!==paintedHeight) resizeTimer=setTimeout(repaint,220);
    }
    if (strips.length) window.addEventListener("resize",resize,{passive:true});
    function tint() {
      const night = document.documentElement.dataset.theme==="dark";
      if (night === lastNight) return;
      lastNight = night;
      repaint();
      const sprites = new Map();
      for (const {flake,variant} of flakes) {
        const depth = flake.dataset.depth;
        const key = depth==="far" ? depth : depth+variant;
        if (!sprites.has(key)) {
          const tile = snowSprite(depth,variant,night);
          sprites.set(key, shared ? tile.toDataURL() : tile);
        }
        if (shared) {
          flake.src = sprites.get(key);
          continue;
        }
        const ctx = flake.getContext("2d");
        if (!ctx) continue;
        ctx.clearRect(0,0,flake.width,flake.height);
        ctx.drawImage(sprites.get(key),0,0);
      }
    }
    tint();
    const observer = new MutationObserver(tint);
    observer.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
    document.getElementById("seasonalAuroraTopGlow").after(snow);
    _snowCleanup = () => {
      window.removeEventListener("resize",resize);
      clearTimeout(resizeTimer);
      observer.disconnect();
      snow.remove();
    };
  }

  // Keep snowfall through February without extending New Year decorations.
  function syncSnow() {
    if (_isActive || new Date().getMonth()<2) mountSnowLayers();
    else if (_snowCleanup) {
      _snowCleanup();
      _snowCleanup = null;
    }
  }

  function unmountSeasonVisuals() {
    if (typeof _garlandCleanup === "function") {
      _garlandCleanup();
      _garlandCleanup = null;
    } else {
      document.getElementById("seasonalGarland")?.remove();
    }
    removeCardSnowCaps();
  }

  function applySeasonState(active) {
    mountAuroraGlow();
    _isActive = Boolean(active);
    syncSnow();
    if (_isActive) {
      document.body.classList.add("season-newyear");

      mountSidebarGarland();
      decorateCardsWithSnow(document);
      observeDynamicCards();
    } else {
      document.body.classList.remove("season-newyear");
      unmountSeasonVisuals();
    }

  }

  function init() {
    if (document.querySelector(".site-nav")) {
      const syncGarland = () => {
        if (isNewYearSeason()) mountSidebarGarland();
        else if (_garlandCleanup) { _garlandCleanup(); _garlandCleanup = null; }
      };
      syncGarland();
      document.addEventListener("visibilitychange", syncGarland);
      return;
    }
    applySeasonState(isNewYearSeason());
    window.addEventListener("aurora:perfchange", () => {
      if (!_snowCleanup) return;
      _snowCleanup();
      _snowCleanup = null;
      syncSnow();
    });
    let visited = new WeakSet();
    window.addEventListener("aurora:viewchange", () => {
      if (!_isActive) return;
      requestAnimationFrame(() => {
        const panel = document.querySelector(".view.is-active");
        if (panel && !visited.has(panel)) {
          visited.add(panel);
          decorateCardsWithSnow(panel);
        }
      });
    });
    const sync = () => {
      if (document.hidden) return;
      syncSnow();
      if (isNewYearSeason() !== _isActive) { visited = new WeakSet(); applySeasonState(!_isActive); }
    };
    document.addEventListener("visibilitychange", sync);
    setInterval(sync, 60000);
  }

  return { init, isNewYearSeason, decorateCardsWithSnow };
})();

document.addEventListener("DOMContentLoaded", () => {
  try {
    SeasonalAtmosphere.init();
  } catch (e) {
    console.error("[INIT ERROR] SeasonalAtmosphere:", e);
  }
});
window.SeasonalAtmosphere = SeasonalAtmosphere;
