// Calendar dates are local YYYY-MM-DD labels. Use UTC only for integer day
// arithmetic so daylight saving never skips a link or counts one twice.
const HabitChains = (() => {
  const key = "aurora.habitChains.v1";
  const labels = ["Pzt","Sal","Çar","Per","Cum","Cmt","Paz"];
  const day = date => Date.parse(date + "T00:00:00Z") / 86400000;
  const weekday = n => ((n + 3) % 7 + 7) % 7;
  const nameKey = title => title.trim().normalize("NFC").toLocaleLowerCase("tr-TR").replace(/\s+/g," ");
  const scheduled = (mask,n) => Boolean(mask & (1 << weekday(n)));

  function score(mask, dates, today) {
    const days = [...(dates instanceof Set ? dates : new Set(dates))].filter(n => n <= today && scheduled(mask,n)).sort((a,b)=>a-b);
    const previous = n => {
      for (let i=1;i<=7;i++) if (scheduled(mask,n-i)) return n-i;
    };
    let last, current=0, best=0;
    for (const n of days) {
      current = last === previous(n) ? current+1 : 1;
      best = Math.max(best,current);
      last = n;
    }
    if (last !== today && last !== previous(today)) current = 0;
    return {current,best};
  }

  function read() {
    const list = JSON.parse(localStorage.getItem(key) || "[]");
    if (!Array.isArray(list) || !list.every(h => h && typeof h.title==="string" &&
        h.title.trim() && Number.isInteger(h.mask) && h.mask>0 && h.mask<=127)) throw Error("Invalid chains");
    return list;
  }

  function save(list) {
    try { localStorage.setItem(key,JSON.stringify(list)); }
    catch { Toast.show("Zincir kaydedilemedi. Cihazdaki boş alanı kontrol et."); return false; }
    render();
    return true;
  }

  function mount() {
    const grid = document.querySelector("#view-home .summary-grid");
    if (!grid) return;
    const card = document.createElement("article");
    card.id = "habitChains";
    card.className = "summary-card";
    card.innerHTML = `
      <div class="card-header"><h2 class="card-title">Zinciri kırma</h2>
        <button type="button" class="btn btn-soft" aria-expanded="false" aria-controls="chainForm">Zincir ekle</button>
      </div>
      <form id="chainForm" hidden>
        <label>Alışkanlığın veya takvimdeki etkinliğin adı
          <input maxlength="70" placeholder="Örneğin kitap oku" autocomplete="off">
        </label>
        <fieldset><legend>Hangi günler?</legend>
          <div class="chain-week">${labels.map((l,i)=>'<label><input type="checkbox" checked value="'+i+'"><span>'+l+'</span></label>').join("")}</div>
        </fieldset>
        <p>Seçmediğin günler seriyi bozmaz. Aynı adlı tamamlanmış etkinlikler geçmişe dönük sayılır. Bugünü tamamladığında eşleşen etkinlik yoksa takvime bir kayıt eklenir. Zincir ayarları bu cihazda saklanır.</p>
        <button class="btn btn-primary">Takibe başla</button>
      </form>
      <div id="chainList" aria-live="polite"></div>`;
    grid.after(card);
    const form = card.querySelector("form");
    const toggle = card.querySelector("button");
    const input = form.querySelector("input");
    toggle.onclick = () => {
      const open = toggle.getAttribute("aria-expanded") !== "true";
      toggle.setAttribute("aria-expanded",String(open));
      toggle.textContent = open ? "Kapat" : "Zincir ekle";
      form.hidden = false;
      form.inert = !open;
      AuroraMotion.play(form,[form],open,()=>{ form.hidden = !open; });
      if (open) input.focus({preventScroll:true});
    };
    form.onsubmit = e => {
      e.preventDefault();
      const title = input.value.trim();
      const mask = [...form.querySelectorAll(":checked")].reduce((m,el)=>m | (1 << Number(el.value)),0);
      if (!title) { input.focus(); return Toast.show("Alışkanlığına bir ad ver."); }
      if (!mask) return Toast.show("En az bir gün seç.");
      const list = read();
      if (list.some(h=>nameKey(h.title)===nameKey(title))) return Toast.show("Bu zincir zaten var.");
      if (save([...list,{title,mask}])) { form.reset(); toggle.click(); toggle.focus(); }
    };
    window.addEventListener("storage",e=>{ if (!e.key || e.key===key) render(); });
    return card;
  }

  const pending = new Set();
  let previousView;
  function render() {
    const card = $("habitChains") || mount();
    if (!card) return;
    const host = $("chainList");
    let list;
    try { list = read(); }
    catch {
      previousView = null;
      host.textContent = "Zincir ayarları okunamadı.";
      card.querySelector("button").disabled = true;
      card.querySelector("form").hidden = true;
      return;
    }
    card.querySelector("button").disabled = false;
    if (!list.length) {
      previousView = null;
      host.textContent = "Her gün ya da seçtiğin günlerde bir alışkanlığı takip et.";
      return;
    }
    const date = DateUtils.toLocalDateStr();
    // Keep keyboard focus and animation state across home clock ticks.
    const definitions = JSON.stringify(list);
    const revision = DataStore._revision;
    const source = DataStore.state.items;
    if (previousView && previousView.source === source && previousView.date === date &&
        previousView.revision === revision && previousView.definitions === definitions) return;
    const today = day(date);
    const groups = new Map(list.map(h=>[nameKey(h.title),[]]));
    for (const item of source) {
      if (item.type === "event" && item.date && item.date <= date && (item.completed || item.date===date))
        groups.get(nameKey(item.title))?.push(item);
    }
    const fragment = document.createDocumentFragment();
    for (const habit of list) {
      const {title,mask} = habit;
      const items = groups.get(nameKey(title));
      const done = new Set(items.filter(i=>i.completed).map(i=>day(i.date)));
      const {current,best} = score(mask,done,today);
      const row = document.createElement("section");
      row.className = "chain-row";
      row.innerHTML = `<strong></strong><span>${current} gün seri · Rekor ${best}</span>
        <div class="chain-week"></div><div class="chain-actions">
        <button type="button" class="btn btn-soft"></button>
        <button type="button" class="btn btn-ghost">Takibi bırak</button></div>`;
      row.querySelector("strong").textContent = title;
      const week = row.querySelector(".chain-week");
      for (let n=today-6;n<=today;n++) {
        const el = document.createElement("span");
        const state = !scheduled(mask,n) ? "Dinlenme" : done.has(n) ? "Tamamlandı" : n===today ? "Bugün" : "Eksik";
        el.dataset.state = state;
        el.textContent = labels[weekday(n)];
        el.title = el.textContent+" · "+state;
        el.setAttribute("aria-label",el.title);
        if (n===today) el.setAttribute("aria-current","date");
        week.append(el);
      }
      const [action,remove] = row.querySelectorAll("button");
      const due = scheduled(mask,today);
      const matches = items.filter(i=>i.date===date);
      const habitKey = nameKey(title);
      action.disabled = !due || pending.has(habitKey);
      action.textContent = !due ? "Dinlenme günü" : done.has(today) ? "Tamamlandı · Takvimde aç" :
        matches.length>1 ? "Takvimden seç" : "Bugünü tamamla";
      action.onclick = async () => {
        if (date!==DateUtils.toLocalDateStr()) return render();
        const now = DataStore.getItemsByDate(date).filter(i=>i.type==="event" && nameKey(i.title)===nameKey(title));
        if (now.length>1 || now[0]?.completed) {
          Router.navigate("calendar");
          CalendarView.focusDate(date);
          return;
        }
        if (pending.has(habitKey)) return;
        pending.add(habitKey);
        action.disabled = true;
        action.setAttribute("aria-busy","true");
        try {
          const result = await DataStore.completeHabit(date,title,t=>nameKey(t)===habitKey);
          if (result?.ok) Toast.show("Bugün tamamlandı. Takvimden geri alabilirsin.");
          else if (result) Toast.show("Plan değişti. Takvimini kontrol et.");
          else Toast.show("Kaydedilemedi. Tekrar deneyebilirsin.");
        } finally {
          pending.delete(habitKey);
          previousView = null;
          render();
        }
      };
      remove.onclick = () => {
        if (remove.dataset.confirm) {
          save(read().filter(h=>nameKey(h.title)!==nameKey(title)));
        } else {
          remove.dataset.confirm = "1";
          remove.textContent = "Takibi bitir · Kayıtlar kalsın";
          setTimeout(() => { delete remove.dataset.confirm; remove.textContent="Takibi bırak"; }, 5000);
        }
      };
      fragment.append(row);
    }
    host.replaceChildren(fragment);
    previousView = {source,date,revision,definitions};
  }
  // Share counts only with the local guide. Use the same calendar semantics as
  // the card, without rendering a hidden view or exposing titles in chat.
  function summary() {
    let list;
    try { list = read(); } catch { return null; }
    if (!list.length) return null;
    const date = DateUtils.toLocalDateStr();
    const today = day(date);
    const due = new Set(list.filter(h=>scheduled(h.mask,today)).map(h=>nameKey(h.title)));
    const count = due.size;
    if (count) {
      for (const item of DataStore.state.items) {
        if (item.date===date && item.type==="event" && item.completed) due.delete(nameKey(item.title));
        if (!due.size) break;
      }
    }
    return {date,due:count,remaining:due.size};
  }

  return {render,score,summary};
})();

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
    HabitChains.render();
    DayPlan.render();
    const countEl = $("todayPlansCount");
    const bodyEl = $("todayPlansBody");
    const progressWrap = $("todayProgressWrap");
    const progressText = $("todayProgressText");
    const progressPct = $("todayProgressPct");
    const progressFill = $("todayProgressFill");
    if (!countEl || !bodyEl) return;

    const today = DateUtils.toLocalDateStr();
    const items = DataStore.getItemsByDate(today);
    const now = new Date();
    const doneCount = items.filter((it) => Boolean(it.completed)).length;
    const remainingCount = items.length - doneCount;

    if (!items.length) {
      countEl.textContent = "Serbest gün";
      if (progressWrap) progressWrap.classList.add("is-hidden");
      bodyEl.innerHTML = `<p class="placeholder-text">Bugün boş görünüyor — yukarıdan hızlıca yeni bir plan ekleyebilirsin.</p>`;
      return;
    }

    AuroraFeedback.counter(countEl,remainingCount === 0
      ? `Tamamlandı · ${items.length}/${items.length}`
      : `${remainingCount} kaldı · ${items.length} kayıt`);

    const passedCount = items.filter((it) => !it.completed && DateUtils.getTimeState(it, now).state === "passed").length;
    const pct = Math.round((doneCount / items.length) * 100);
    const passedPct = Math.min(Math.round((passedCount / items.length) * 100), 100 - pct);

    const nowMin = now.getHours() * 60 + now.getMinutes();
    let nextLabel = "";
    const upcomingTimed = items
      .filter((it) => !it.completed && it.time && /^\d{2}:\d{2}$/.test(it.time))
      .map((it) => {
        const [h, m] = it.time.split(":").map(Number);
        const start = h * 60 + m;
        const dur = Number(it.durationMin) || 45;
        return { it, start, end: start + dur };
      })
      .sort((a, b) => a.start - b.start);

    const activeNow = upcomingTimed.find((x) => nowMin >= x.start && nowMin < x.end);
    const nextUp = upcomingTimed.find((x) => x.start > nowMin);
    if (activeNow) {
      const leftMin = activeNow.end - nowMin;
      nextLabel = `Şimdi: ${activeNow.it.title} (${leftMin} dk kaldı)`;
    } else if (nextUp) {
      const diff = nextUp.start - nowMin;
      const rel = diff < 60 ? `${diff} dk sonra` : `${Math.floor(diff / 60)}s ${diff % 60 ? `${diff % 60}dk ` : ""}sonra`;
      nextLabel = `Sıradaki: ${nextUp.it.time} ${nextUp.it.title} (${rel})`;
    }

    if (progressWrap) progressWrap.classList.remove("is-hidden");
    if (progressText) {
      if (remainingCount === 0) {
        progressText.textContent = `Tüm planlar tamamlandı (${doneCount}/${items.length}) · Günün geri kalanı serbest`;
      } else {
        const parts = [`${doneCount}/${items.length} tamamlandı`];
        if (passedCount > 0) parts.push(`${passedCount} süresi geçti`);
        if (nextLabel) parts.push(nextLabel);
        progressText.textContent = parts.join(" · ");
      }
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
      title.textContent = Annual.displayTitle(item);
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
        ? (timeInfo.state === "passed" ? `${item.time} · Geçti` : item.time)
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
    const defaultHint = "Tarih ve saati yaz, Enter ile kaydet. Ekran görüntüsü de yapıştırabilirsin.";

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

          const data = await ClassicTasks.ai("parseQuick",{ text, today: todayStr, weekday });

          if (data) {
            if (!data.fallback && Array.isArray(data.items) && data.items.length > 1) {
              multiParsed = data.items;
            } else if (!data.fallback && data.parsed) {
              const p = data.parsed;
              d = {
                ...d,
                date: d.date || p.date || "",
                time: d.time || (d.date ? "" : p.time || ""),
                _aiLabel: p.shortLabel,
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
          if(err===ClassicTasks.cancelled)return;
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
            const type = TextUtils.quickType(chunk,pd);
            return {
              title: (pd.cleanText || chunk).slice(0, 70),
              description: pd.cleanText || chunk,
              date: pd.date || "",
              time: pd.time || "",
              type,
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
          const itemType = p.type === "note" ? "note" : TextUtils.quickType(p.title,p,p.type);
          if (itemType === "event") evCount += 1;
          else noteCount += 1;
          DataStore.createItem({
            type: itemType,
            title: String(p.title || "Plan").trim().slice(0, 70),
            shortLabel: TextUtils.quickLabel(p.title,p.shortLabel),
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
      const itemType = TextUtils.quickType(text,DateTimeParser.extract(text),d._aiType);
      const cleanedBase = (d.cleanText && d.cleanText.trim()) || text;
      const rawAiTitle = typeof d._aiTitle === "string" ? d._aiTitle.trim() : "";
      const cleanAiTitle = rawAiTitle ? (DateTimeParser.extract(rawAiTitle).cleanText || rawAiTitle) : "";
      const title = (d.cleanText?.trim() || cleanAiTitle || cleanedBase).split("\n")[0].slice(0, 70);
      const shortLabel = TextUtils.quickLabel(title,d._aiLabel);
      const content = (d._aiDescription && d._aiDescription.trim()) ? d._aiDescription.trim() : cleanedBase;
      const priority = (typeof d._aiPriority === "number" && [0, 1, 2, 3].includes(d._aiPriority)) ? d._aiPriority : 0;
      const tags = Array.isArray(d._aiTags) ? d._aiTags.slice(0, 2) : [];

      DataStore.createItem({
        type: itemType,
        title,
        shortLabel,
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
      const timeSuffix = d.time ? ` · ${d.time}` : itemType === "event" ? " · Tüm gün" : "";
      Toast.show(`${itemType === "event" ? "Etkinlik" : "Not"} eklendi · ${DateUtils.formatFriendlyTurkish(targetDate)}${timeSuffix}`);
    });
  },
};


const DailyAiActionEnhancer = {
  actions: [],
  _observer: null,
  _rafId: null,
  _titles: new WeakMap(),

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
      let cached = this._titles.get(it);
      if (!cached || cached.raw !== it.title) {
        cached = {raw:it.title, normalized:this._normLabel(it.title || "")};
        this._titles.set(it, cached);
      }
      const itTitle = cached.normalized;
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
    btn.querySelector(".ai-action-icon")?.remove();
    this._setChipPriorityBadge(btn, item.priority);
    const label = btn.querySelector(".ai-action-label");
    if (label) label.textContent = AiNavigation.label(act,item);
    btn.title = "Günlük akışta aç";
  },

  _syncDom() {
    const homeEl = $("homeAiContainer");
    if (Router.currentView !== "home" || !homeEl || !this.actions.length) return;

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

      const matchedAct = btn._dailySource || this.actions.find((act) => {
        const lbl = this._normLabel(act.label || act.title || "");
        return lbl && (btnText === lbl || btnText.includes(lbl) || lbl.includes(btnText));
      });
      if (!matchedAct) return;

      btn._auroraDailyAction = matchedAct;
      const existing = this._findMatchingItem(matchedAct);
      if (existing) {
        this._applyOpenState(btn, existing, matchedAct);
      } else {
        const label = btn.querySelector(".ai-action-label");
        if (label) label.textContent = AiNavigation.label(matchedAct);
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
            AiNavigation.open("timeline",targetDate);
            return;
          }

          if (!DateUtils.canSuggest(act)) {
            btn.remove();
            return Toast.show("Bu önerinin saati geçti.");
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
            durationMin: Number(act.durationMin) || 60,
            source: "daily-ai",
          });

          act.existingItemId = created.id;
          act.existingDate = created.date;
          act.mode = "open";

          // Transition: green confirmation -> purple open chip after 850ms
          btn.disabled = true;
          btn.classList.remove("is-daily-open");
          btn.classList.add("is-daily-just-added");
          const label = btn.querySelector(".ai-action-label");
          if (label) label.textContent = "Eklendi · " + created.title;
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
    if (this._rafId || Router.currentView !== "home") return;
    this._rafId = requestAnimationFrame(() => {
      this._rafId = null;
      this._syncDom();
    });
  },

  setActions(list) {
    if (!Array.isArray(list)) return;
    this.actions = list.filter(a => DateUtils.canSuggest(a)).map((a) => ({ ...a }));
    this.scheduleSync();

  },

  init() {
    if (!this._eventBound && typeof AuroraApi !== "undefined") {
      this._eventBound = true;
      AuroraApi.events.on("ai:daily", (d) => {
        if (d && d.data && Array.isArray(d.data.quickActions)) {
          this.setActions(d.data.quickActions);
        }
      });
    }

    const cachedActions = DataStore.state?.dailyAiCache?.quickActions;
    if (Array.isArray(cachedActions) && cachedActions.length) {
      this.setActions(cachedActions);
    }

    const homeEl = $("homeAiContainer");
    if (homeEl && !this._observer) {
      this._observer = new MutationObserver(() => this.scheduleSync());
      // Reconcile only when the AI card is replaced. Observing its children
      // would trigger another frame every time we update a badge or icon.
      this._observer.observe(homeEl, { childList: true });
    }
  },
};

