/**
 * Aurora — Harici Kütüphanesiz Pastel Türkçe Tarih & 24 Saatlik Hızlı Saat Seçici
 * Tüm input[type="date"], input[type="time"] ve input[data-time-input] alanlarına otomatik bağlanır.
 */

const PastelPicker = (() => {
  const MONTHS = [
    "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
  ];
  const WEEKDAYS = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
  const MINUTES = ["00", "05", "10", "15", "20", "25", "30", "35", "40", "45", "50", "55"];
  const TIME_PRESETS = ["09:00", "12:00", "14:00", "18:00", "20:00"];

  const pad = (n) => String(n).padStart(2, "0");
  const toYMD = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const SVG_CALENDAR = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="3"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>`;
  const SVG_CLOCK = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15.5 14"></polyline></svg>`;

  function enhanceInputs(root = document) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('input[type="date"], input[type="time"], input[data-time-input]').forEach((input) => {
      if (input.dataset.ppEnhanced === "1" || input.parentElement?.classList.contains("pp-input-wrap")) return;
      input.dataset.ppEnhanced = "1";

      const wrap = document.createElement("span");
      wrap.className = "pp-input-wrap";
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);

      const icon = document.createElement("span");
      icon.className = "pp-input-icon";
      icon.setAttribute("aria-hidden", "true");
      icon.innerHTML = input.type === "date" ? SVG_CALENDAR : SVG_CLOCK;
      wrap.appendChild(icon);

      wrap.addEventListener("click", (e) => {
        if (e.target === wrap || e.target === icon) {
          e.preventDefault();
          input.focus();
          openFor(input);
        }
      });
    });
  }

  let popover = null;
  let activeInput = null;
  let mode = null;
  let viewYear = new Date().getFullYear();
  let viewMonth = new Date().getMonth();
  let selHour = "";
  let selMinute = "";

  function ensurePopover() {
    if (popover) return popover;
    popover = document.createElement("div");
    popover.id = "auroraPicker";
    popover.className = "pastel-picker is-hidden";
    popover.setAttribute("role", "dialog");
    popover.setAttribute("aria-modal", "false");
    document.body.appendChild(popover);
    return popover;
  }

  function emitChange(input, value) {
    if (input.id === "calItemTime") {
      input.dataset.allDay = String(!value);
      input.placeholder = "Tüm Gün";
    }
    input.value = value;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function positionPopover() {
    if (!popover || !activeInput) return;
    const rect = activeInput.getBoundingClientRect();
    const viewport = window.visualViewport;
    const gap = 8;
    const x = viewport?.offsetLeft || 0, y = viewport?.offsetTop || 0;
    const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
    let top = y + gap, bottom = y + height - gap;
    // Desktop title bar, split navigation and mobile footer may all differ
    // in height. Use their actual geometry after zoom or layout changes.
    for (const bar of document.querySelectorAll("#auroraTitlebar,.sidebar,#seasonalGarland,#auroraDemoBar,.demo-bar,#auroraStatusbar")) {
      const r = bar.getBoundingClientRect();
      if (!r.height || r.width < width * .45 || r.height >= height * .5) continue;
      if (r.bottom <= y + height / 2) top = Math.max(top,r.bottom + gap);
      else if (r.top >= y + height / 2) bottom = Math.min(bottom,r.top - gap);
    }
    if (!rect.width || !rect.height || rect.bottom <= top || rect.top >= bottom ||
        rect.left >= x+width || rect.right <= x || bottom <= top) {
      close(false);
      return;
    }
    const above = Math.max(0,rect.top-gap-top);
    const below = Math.max(0,bottom-rect.bottom-gap);
    popover.style.maxWidth = Math.max(0,width-2*gap)+"px";
    if (mode === "select") popover.style.width = Math.max(196, rect.width)+"px";
    popover.style.setProperty("--picker-room", Math.max(above,below)+"px");
    const natural = popover.scrollHeight + 2;
    const up = below < natural && above > below;
    const space = Math.max(above,below);
    const overlay = space < Math.min(150,natural);
    const room = overlay ? bottom-top : up ? above : below;
    popover.style.maxHeight = Math.floor(room)+"px";
    const w = popover.offsetWidth, h = popover.offsetHeight;
    const left = Math.max(x+gap,Math.min(rect.left,x+width-w-gap));
    const target = up ? rect.top-gap-h : rect.bottom+gap;
    popover.style.left = Math.round(left)+"px";
    popover.style.top = Math.round(Math.max(top,Math.min(target,bottom-h)))+"px";
    popover.dataset.side = up ? "above" : "below";
  }

  function close(restore = true) {
    if (!popover || !activeInput) return;
    const anchor = activeInput;
    activeInput = null;
    mode = null;
    anchor.setAttribute("aria-expanded","false");
    anchor.removeAttribute("aria-controls");
    if (restore && popover.contains(document.activeElement)) anchor.focus({preventScroll:true});
    popover.classList.add("is-hidden");
    popover.replaceChildren();
    popover.removeAttribute("style");
  }

  function reveal(row, list) {
    if (!row || !list) return;
    const delta = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
    list.scrollTop += delta - (list.clientHeight - row.offsetHeight) / 2;
  }

  function renderOptions(input) {
    const el = ensurePopover();
    el.className = "pastel-picker pastel-picker-options";
    el.setAttribute("role","listbox");
    el.removeAttribute("aria-modal");
    for (const option of input.options) {
      if (option.hidden) continue;
      const row = document.createElement("div");
      row.className = "pp-option";
      row.tabIndex = -1;
      row.setAttribute("role","option");
      row.setAttribute("aria-selected",String(option.selected));
      row.setAttribute("aria-disabled",String(option.disabled));
      row.textContent = option.text;
      row.addEventListener("click",()=>{
        if (option.disabled) return;
        close();
        if (!option.selected) emitChange(input, option.value);
      });
      el.appendChild(row);
    }
    positionPopover();
    const selected = el.querySelector('[aria-selected=true]') || el.firstElementChild;
    selected?.focus({preventScroll:true});
    reveal(selected,el);
  }

  function renderDatePicker() {
    const el = ensurePopover();
    const todayStr = toYMD(new Date());
    const currentVal = activeInput?.value || "";

    el.innerHTML = "";
    el.className = "pastel-picker pastel-picker-date";

    const header = document.createElement("div");
    header.className = "pp-header";

    const prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "pp-nav-btn";
    prevBtn.setAttribute("aria-label", "Önceki ay");
    prevBtn.textContent = "‹";
    prevBtn.addEventListener("click", () => {
      viewMonth -= 1;
      if (viewMonth < 0) { viewMonth = 11; viewYear -= 1; }
      renderDatePicker();
    });

    const title = document.createElement("span");
    title.className = "pp-title";
    title.textContent = `${MONTHS[viewMonth]} ${viewYear}`;

    const nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "pp-nav-btn";
    nextBtn.setAttribute("aria-label", "Sonraki ay");
    nextBtn.textContent = "›";
    nextBtn.addEventListener("click", () => {
      viewMonth += 1;
      if (viewMonth > 11) { viewMonth = 0; viewYear += 1; }
      renderDatePicker();
    });

    header.append(prevBtn, title, nextBtn);

    const wkRow = document.createElement("div");
    wkRow.className = "pp-weekdays";
    WEEKDAYS.forEach((w) => {
      const s = document.createElement("span");
      s.textContent = w;
      wkRow.appendChild(s);
    });

    const grid = document.createElement("div");
    grid.className = "pp-days-grid";

    const first = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const offset = (first.getDay() + 6) % 7;
    const total = Math.ceil((offset + daysInMonth) / 7) * 7;
    const start = new Date(viewYear, viewMonth, 1 - offset);
    const disallowPast =
      (activeInput?.id === "noteDateInput" && !document.getElementById("noteEditId")?.value) ||
      (activeInput?.id === "calItemDate" && !document.getElementById("calEditId")?.value &&
       !Annual.labels[document.getElementById("calItemType")?.value]);

    for (let i = 0; i < total; i++) {
      const dt = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const ymd = toYMD(dt);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "pp-day";
      btn.textContent = String(dt.getDate());

      const isDisabledPast = disallowPast && ymd < todayStr;
      if (dt.getMonth() !== viewMonth) btn.classList.add("is-outside");
      if (ymd === todayStr) btn.classList.add("is-today");
      if (ymd === currentVal) btn.classList.add("is-selected");
      if (typeof HolidayEngine !== "undefined" && HolidayEngine.getHolidayForDate(ymd)) {
        btn.classList.add("is-holiday");
      }
      if (isDisabledPast) {
        btn.classList.add("is-disabled");
        btn.disabled = true;
        btn.setAttribute("aria-disabled", "true");
      }

      btn.addEventListener("click", () => {
        if (isDisabledPast) return;
        if (activeInput) emitChange(activeInput, ymd);
        close();
      });

      grid.appendChild(btn);
    }

    const footer = document.createElement("div");
    footer.className = "pp-footer";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "pp-foot-btn";
    clearBtn.textContent = "Temizle";
    clearBtn.addEventListener("click", () => {
      if (activeInput) emitChange(activeInput, "");
      close();
    });

    const todayBtn = document.createElement("button");
    todayBtn.type = "button";
    todayBtn.className = "pp-foot-btn is-accent";
    todayBtn.textContent = "Bugün";
    todayBtn.addEventListener("click", () => {
      if (activeInput) emitChange(activeInput, todayStr);
      close();
    });

    footer.append(clearBtn, todayBtn);
    el.append(header, wkRow, grid, footer);
    positionPopover();
  }

  function renderTimePicker() {
    const el = ensurePopover();
    el.innerHTML = "";
    el.className = "pastel-picker pastel-picker-time";

    const header = document.createElement("div");
    header.className = "pp-header";
    const title = document.createElement("span");
    title.className = "pp-title";
    const emptyLabel = activeInput?.placeholder || "Tüm Gün";
    const displayTime = selHour && selMinute ? `${selHour}:${selMinute}` : emptyLabel;
    title.textContent = `Saat Seç (${displayTime})`;
    header.appendChild(title);

    const allDayBtn = document.createElement("button");
    allDayBtn.type = "button";
    allDayBtn.className = `pp-preset-chip pp-all-day-btn${!selHour && !selMinute && emptyLabel !== "09:00" ? " is-selected" : ""}`;
    allDayBtn.textContent = "Tüm Gün";
    allDayBtn.addEventListener("click", () => {
      selHour = "";
      selMinute = "";
      if (activeInput) emitChange(activeInput, "");
      close();
    });
    header.appendChild(allDayBtn);

    const presets = document.createElement("div");
    presets.className = "pp-presets";
    TIME_PRESETS.forEach((preset) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `pp-preset-chip${`${selHour}:${selMinute}` === preset ? " is-selected" : ""}`;
      btn.textContent = preset;
      btn.addEventListener("click", () => {
        const [h, m] = preset.split(":");
        selHour = h;
        selMinute = m;
        if (activeInput) emitChange(activeInput, preset);
        close();
      });
      presets.appendChild(btn);
    });

    const cols = document.createElement("div");
    cols.className = "pp-time-cols";

    const hourCol = document.createElement("div");
    hourCol.className = "pp-time-col";
    const hourHead = document.createElement("span");
    hourHead.className = "pp-col-label";
    hourHead.textContent = "Saat";
    hourCol.appendChild(hourHead);

    const hourList = document.createElement("div");
    hourList.className = "pp-time-list";
    for (let h = 0; h < 24; h++) {
      const val = pad(h);
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pp-time-opt${val === selHour ? " is-selected" : ""}`;
      b.textContent = val;
      b.addEventListener("click", () => {
        selHour = val;
        if (!selMinute) selMinute = "00";
        // Commit only a complete time. A provisional HH:00 can be in
        // the past even when the intended HH:45 is still ahead.
        hourList.querySelector(".is-selected")?.classList.remove("is-selected");
        b.classList.add("is-selected");
        title.textContent = "Saat Seç (" + selHour + ":" + selMinute + ")";
        if (document.activeElement === b && !document.documentElement.hasAttribute("data-pointer-focus")) {
          (minList.querySelector(".is-selected") || minList.firstElementChild)?.focus();
        }
      });
      hourList.appendChild(b);
    }
    hourCol.appendChild(hourList);

    const minCol = document.createElement("div");
    minCol.className = "pp-time-col";
    const minHead = document.createElement("span");
    minHead.className = "pp-col-label";
    minHead.textContent = "Dakika";
    minCol.appendChild(minHead);

    const minList = document.createElement("div");
    minList.className = "pp-time-list";
    MINUTES.forEach((val) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `pp-time-opt${val === selMinute ? " is-selected" : ""}`;
      b.textContent = val;
      b.addEventListener("click", () => {
        if (!selHour) selHour = "09";
        selMinute = val;
        if (activeInput) emitChange(activeInput, `${selHour}:${selMinute}`);
        close();
      });
      minList.appendChild(b);
    });
    minCol.appendChild(minList);

    cols.append(hourCol, minCol);

    const footer = document.createElement("div");
    footer.className = "pp-footer";

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.className = "pp-foot-btn";
    clearBtn.textContent = "Temizle";
    clearBtn.addEventListener("click", () => {
      selHour = "";
      selMinute = "";
      if (activeInput) emitChange(activeInput, "");
      close();
    });

    const nowBtn = document.createElement("button");
    nowBtn.type = "button";
    nowBtn.className = "pp-foot-btn";
    nowBtn.textContent = "Şimdi";
    nowBtn.addEventListener("click", () => {
      const now = new Date();
      const val = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
      if (activeInput) emitChange(activeInput, val);
      close();
    });

    const okBtn = document.createElement("button");
    okBtn.type = "button";
    okBtn.className = "pp-foot-btn is-accent";
    okBtn.textContent = "Tamam";
    okBtn.addEventListener("click", () => {
      const value = selHour && selMinute ? `${selHour}:${selMinute}` : "";
      if (activeInput) emitChange(activeInput, value);
      close();
    });

    footer.append(clearBtn, nowBtn, okBtn);
    el.append(header, presets, cols, footer);
    positionPopover();

    requestAnimationFrame(() => {
      if (!hourList.isConnected) return;
      reveal(hourList.querySelector(".is-selected"),hourList);
      reveal(minList.querySelector(".is-selected"),minList);
    });
  }

  function openFor(input) {
    if (activeInput === input && popover && !popover.classList.contains("is-hidden")) {
      return;
    }
    close(false);
    activeInput = input;
    const el = ensurePopover();
    const select = input instanceof HTMLSelectElement;
    input.setAttribute("aria-expanded","true");
    input.setAttribute("aria-controls",el.id);
    el.setAttribute("aria-label",input.getAttribute("aria-label") || "Seçim");
    el.scrollTop = 0;
    if (select) {
      mode = "select";
      renderOptions(input);
      return;
    }
    el.setAttribute("role","dialog");
    el.setAttribute("aria-modal","false");
    const isTimeInput = input.type === "time" || input.hasAttribute("data-time-input");
    mode = isTimeInput ? "time" : "date";

    if (mode === "date") {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.value || "");
      if (m) {
        viewYear = Number(m[1]);
        viewMonth = Number(m[2]) - 1;
      } else {
        const now = new Date();
        viewYear = now.getFullYear();
        viewMonth = now.getMonth();
      }
      renderDatePicker();
    } else if (mode === "time") {
      const m = /^(\d{2}):(\d{2})$/.exec(input.value || "");
      if (m) {
        selHour = m[1];
        selMinute = m[2];
      } else {
        selHour = "";
        selMinute = "";
      }
      renderTimePicker();
    }
  }

  function init() {
    enhanceInputs();

    const isMenu = el => el instanceof HTMLSelectElement && !el.disabled && !el.multiple &&
      el.matches("#calItemType,#calItemPriority,#calItemDuration,#notePriorityInput") &&
      !matchMedia("(forced-colors: active)").matches;
    const isTarget = (el) =>
      el instanceof HTMLInputElement && (el.type === "date" || el.type === "time" || el.hasAttribute("data-time-input"));

    document.addEventListener("mousedown", (e) => {
      if (e.button === 0 && (isTarget(e.target) || isMenu(e.target)) && !e.target.disabled) {
        e.preventDefault();
        e.target.focus({preventScroll:true});
        openFor(e.target);
        return;
      }
      if (activeInput && !popover.contains(e.target)) close(false);
    });
    // Some touch and assistive technologies dispatch click without mousedown.
    document.addEventListener("click", e => {
      if (!isMenu(e.target) && !isTarget(e.target)) return;
      e.preventDefault();
      if (!e.target.disabled && e.target !== activeInput) openFor(e.target);
    });
    document.addEventListener("focusin", e=>{
      if (activeInput && e.target !== activeInput && !popover.contains(e.target)) close(false);
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && activeInput) {
        e.preventDefault();
        e.stopPropagation();
        close();
        return;
      }
      if (activeInput && popover.contains(e.target)) {
        if (e.key === "Tab" && mode === "select") {
          close();
          return;
        }
        const list = e.target.closest(".pp-time-list,[role=listbox]");
        if (!list) return;
        const rows = [...list.children].filter(row => row.getAttribute("aria-disabled")!=="true");
        const index = rows.indexOf(e.target);
        const moves = {Home:0,End:rows.length-1,ArrowUp:index-1,ArrowDown:index+1};
        if (Object.prototype.hasOwnProperty.call(moves,e.key)) {
          e.preventDefault();
          const next = rows[Math.max(0,Math.min(rows.length-1,moves[e.key]))];
          next?.focus({preventScroll:true});
          reveal(next,list);
        } else if (mode === "select" && ["Enter"," "].includes(e.key)) {
          e.preventDefault();
          e.target.click();
        } else if (mode === "select" && e.key.length === 1 && !e.metaKey && !e.ctrlKey) {
          const row = [...rows.slice(index+1),...rows.slice(0,index+1)].find(opt=>
            opt.textContent.toLocaleLowerCase("tr-TR").startsWith(e.key.toLocaleLowerCase("tr-TR")));
          if (row) { row.focus({preventScroll:true}); reveal(row,list); }
        }
        return;
      }
      if ((isTarget(e.target) || isMenu(e.target)) && ["Enter"," ","ArrowDown","ArrowUp"].includes(e.key)) {
        e.preventDefault();
        openFor(e.target);
        if (activeInput && mode !== "select") {
          const target = popover.querySelector(".pp-day.is-selected:not(:disabled),.pp-time-opt.is-selected") ||
            popover.querySelector(".pp-day.is-today:not(:disabled),.pp-time-opt,.pp-day:not(:disabled)") ||
            popover.querySelector("button:not(:disabled)");
          target?.focus({preventScroll:true});
        }
      }
    },true);

    let pending = 0;
    const repositionIfOpen = (e) => {
      if (!popover || popover.classList.contains("is-hidden")) return;
      if (e.target instanceof Node && popover.contains(e.target)) return;
      if (!pending) pending = requestAnimationFrame(() => {
        pending = 0;
        if (popover && !popover.classList.contains("is-hidden")) positionPopover();
      });
    };

    window.visualViewport?.addEventListener("resize",repositionIfOpen,{passive:true});
    window.visualViewport?.addEventListener("scroll",repositionIfOpen,{passive:true});
    window.addEventListener("resize", repositionIfOpen, { passive: true });
    window.addEventListener("scroll", repositionIfOpen, { capture: true, passive: true });
  }

  return { init, close, enhanceInputs };
})();

const initPicker = () => {
  try {
    PastelPicker.init();
  } catch (e) {
    console.error("[INIT ERROR] PastelPicker:", e);
  }
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initPicker);
} else {
  initPicker();
}