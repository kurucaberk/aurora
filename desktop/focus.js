/**
 * Aurora Desktop — Focus Studio (Pomodoro, Offline WebAudio Ambient Sounds & Zen Mode)
 */
(() => {
  const ctx = window.__AURORA_DESKTOP_CTX__;
  if (!ctx) return;
  const {
    desktopBridge,
    showToast,
    esc,
    PluginManager,
    icons: { SVG_CHECK, SVG_CLOSE, SVG_SPARKLE, SVG_RAIN, SVG_WIND, SVG_COFFEE, SVG_FIRE },
  } = ctx;

  // The native decoder makes a continuous PCM loop. Web Audio schedules it on
  // the audio clock, independently of scroll and timer throttling.
  const AmbientAudio = {
    ctx:null, activeType:"", current:null, volume:0.35, epoch:0, pending:"",
    _retire(track) {
      if (!track) return;
      const now = this.ctx.currentTime;
      track.gain.gain.cancelScheduledValues(now);
      track.gain.gain.setTargetAtTime(0, now, 0.095);
      track.source.onended = () => { track.source.disconnect(); track.gain.disconnect(); };
      track.source.stop(now + 0.75);
    },
    stop() {
      this.epoch++;
      this.pending = "";
      this._retire(this.current);
      this.current = null;
      this.activeType = "";
      this._syncButtons();
    },
    setVolume(value) {
      this.volume = Math.max(0,Math.min(1,Number(value)));
      this.current?.gain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.06);
    },
    toggle(type) {
      if (this.activeType === type || this.pending === type) return this.stop();
      return this.play(type);
    },
    async play(type) {
      if (this.activeType === type && !this.pending) return true;
      const epoch = ++this.epoch;
      this.pending = type;
      this._syncButtons();
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.ctx ??= new AudioCtx();
        if (this.ctx.state === "suspended") await this.ctx.resume();
        const data = await desktopBridge().ambientRecording(type);
        if (epoch !== this.epoch) return false;
        const buffer = await this.ctx.decodeAudioData(data instanceof ArrayBuffer ? data : new Uint8Array(data).buffer);
        if (epoch !== this.epoch) return false;
        const source = this.ctx.createBufferSource();
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        source.buffer = buffer;
        source.loop = true;
        source.connect(gain);
        gain.connect(this.ctx.destination);
        source.start();
        gain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.16);
        this._retire(this.current);
        this.current = {source, gain};
        this.activeType = type;
        return true;
      } catch {
        if (epoch === this.epoch) showToast("Ortam sesi başlatılamadı.");
        return false;
      } finally {
        if (epoch === this.epoch) { this.pending = ""; this._syncButtons(); }
      }
    },
    _syncButtons() {
      document.querySelectorAll("[data-ambient-sound]").forEach((b) => {
        const active = b.dataset.ambientSound === this.activeType;
        b.classList.toggle("is-active", active);
        b.setAttribute("aria-pressed", String(active));
        b.setAttribute("aria-busy", String(b.dataset.ambientSound === this.pending));
      });
    },
  };

  /* Focus Studio (Pomodoro, Ambient Audio & Zen Overlay) */
  const FocusStudio = {
    totalSec: 25 * 60,
    remainingSec: 25 * 60,
    running: false,
    timerId: null,
    isOpen: false,
    zenOpen: false,
    linkedTaskId: "",

    format(sec) {
      const m = Math.floor(sec / 60);
      const s = sec % 60;
      return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    },

    playChime() {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        [523.25, 659.25, 783.99].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.16);
          gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + idx * 0.16 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.16 + 0.38);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(ctx.currentTime + idx * 0.16);
          if (idx === 2) osc.onended = () => ctx.close().catch(() => {});
          osc.stop(ctx.currentTime + idx * 0.16 + 0.4);
        });
      } catch (_) {}
    },

    mount() {
      if (document.getElementById("tbPomoPopover")) return;
      const pop = document.createElement("div");
      pop.id = "tbPomoPopover";
      pop.className = "tb-pomo-popover is-hidden";
      pop.innerHTML = `
        <div class="tb-pomo-head">
          <span>Odak Stüdyosu</span>
          <span class="tb-pomo-streak" id="tbPomoStreakBadge">Bugün 0 dk</span>
        </div>
        <div class="tb-pomo-display" id="tbPomoDisplay">25:00</div>
        <select id="tbPomoTaskSelect" class="field-input tb-pomo-task-select" aria-label="Odaklanılacak Görev">
          <option value="">Serbest Odaklanma</option>
        </select>
        <div class="tb-pomo-presets">
          <button type="button" class="tb-pomo-preset" data-pomo-min="5">5</button>
          <button type="button" class="tb-pomo-preset" data-pomo-min="15">15</button>
          <button type="button" class="tb-pomo-preset is-selected" data-pomo-min="25">25</button>
          <button type="button" class="tb-pomo-preset" data-pomo-min="45">45</button>
          <button type="button" class="tb-pomo-preset" data-pomo-min="60">60</button>
        </div>
        <div class="tb-pomo-actions">
          <button type="button" class="btn-primary" id="tbPomoStartBtn" style="padding:8px 10px;">Başlat</button>
          <button type="button" class="btn-soft" id="tbPomoResetBtn" style="padding:8px 10px;">Sıfırla</button>
          <button type="button" class="btn-soft" id="tbPomoZenBtn" title="Tam Ekran Zen Odak Perdesi" style="padding:8px 10px;">Zen</button>
        </div>
        <div class="tb-ambient-section">
          <div class="tb-ambient-head">
            <span title="Blanket · Yağmur © alex36917, düzenleme Porrumentzio · CC BY 4.0 · freesound.org/s/524605 · Rüzgâr felix.blume · Kafe stephan · Odun ateşi ezwa">Çevrimdışı Ortam Sesi</span>
            <button type="button" class="btn-link" id="tbAmbientStopBtn" style="font-size:11px;padding:1px 6px;">Durdur</button>
          </div>
          <div class="tb-ambient-grid">
            <button type="button" class="tb-ambient-btn" data-ambient-sound="rain">${SVG_RAIN}<span>Yağmur</span></button>
            <button type="button" class="tb-ambient-btn" data-ambient-sound="wind">${SVG_WIND}<span>Rüzgâr</span></button>
            <button type="button" class="tb-ambient-btn" data-ambient-sound="cafe">${SVG_COFFEE}<span>Kafe</span></button>
            <button type="button" class="tb-ambient-btn" data-ambient-sound="fire">${SVG_FIRE}<span>Odun ateşi</span></button>
          </div>
          <div class="tb-volume-row">
            <span>Ses</span>
            <input type="range" id="tbAmbientVol" min="5" max="100" value="35" />
          </div>
        </div>
      `;
      document.body.appendChild(pop);

      const zen = document.createElement("div");
      zen.id = "auroraZenOverlay";
      zen.className = "aurora-zen-overlay is-hidden";
      zen.innerHTML = `
        <span class="zen-eyebrow">${SVG_SPARKLE}<span>Aurora Zen Odak Modu</span></span>
        <div class="zen-clock" id="zenClockDisplay">25:00</div>
        <p class="zen-task-title" id="zenTaskTitle">Serbest Odaklanma</p>
        <div class="zen-controls">
          <button type="button" class="btn-primary" id="zenStartBtn">Başlat</button>
          <button type="button" class="btn-soft" id="zenResetBtn">Sıfırla</button>
          <button type="button" class="btn-soft" id="zenDoneTaskBtn" style="display:none;">${SVG_CHECK}<span>Görevi Tamamla</span></button>
          <button type="button" class="btn-soft" id="zenExitBtn">Odaktan Çık (Esc)</button>
        </div>
      `;
      document.body.appendChild(zen);

      document.getElementById("tbPomoBtn")?.addEventListener("click", (e) => {
        e.stopPropagation();
        this.togglePopover();
      });

      pop.querySelectorAll("[data-pomo-min]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const mins = Number(btn.getAttribute("data-pomo-min")) || 25;
          this.stop();
          this.session=null;
          this.totalSec = mins * 60;
          this.remainingSec = this.totalSec;
          if (typeof DayPlan !== "undefined") DayPlan.render();
          pop.querySelectorAll("[data-pomo-min]").forEach((b) => b.classList.toggle("is-selected", b === btn));
          this.render();
        });
      });

      document.getElementById("tbPomoTaskSelect")?.addEventListener("change", (e) => {
        this.linkedTaskId = e.target.value || "";
        this.render();
      });

      document.getElementById("tbPomoStartBtn")?.addEventListener("click", () => (this.running ? this.stop() : this.start()));
      document.getElementById("zenResetBtn").onclick=()=>document.getElementById("tbPomoResetBtn").click();
      document.getElementById("tbPomoResetBtn")?.addEventListener("click", () => {
        this.stop(true);
        this.remainingSec = this.totalSec;
        this.render();
        if (typeof DayPlan !== "undefined") DayPlan.render();
      });
      document.getElementById("tbPomoZenBtn")?.addEventListener("click", () => {
        this.closePopover();
        this.openZen();
      });

      pop.querySelectorAll("[data-ambient-sound]").forEach((b) => {
        b.addEventListener("click", () => AmbientAudio.toggle(b.getAttribute("data-ambient-sound")));
      });
      document.getElementById("tbAmbientStopBtn")?.addEventListener("click", () => AmbientAudio.stop());
      document.getElementById("tbAmbientVol")?.addEventListener("input", (e) => {
        AmbientAudio.setVolume(Number(e.target.value) / 100);
      });

      document.getElementById("zenStartBtn")?.addEventListener("click", () => (this.running ? this.stop() : this.start()));
      document.getElementById("zenExitBtn")?.addEventListener("click", () => this.closeZen());
      document.getElementById("zenDoneTaskBtn")?.addEventListener("click", () => {
        if (this.linkedTaskId && typeof DataStore !== "undefined") {
          DataStore.updateItem(this.linkedTaskId, { completed: true });
          showToast("Bağlı görev tamamlandı işaretlendi");
          this.linkedTaskId = "";
          this.refreshTaskOptions();
          this.render();
        }
      });

      document.addEventListener("click", (e) => {
        if (this.isOpen && !pop.contains(e.target) && !e.target.closest("#tbPomoBtn,#focusNow")) {
          this.closePopover();
        }
      });

      this.refreshTaskOptions();
      this.render();
    },

    togglePopover() {
      const pop = document.getElementById("tbPomoPopover");
      if (!pop) return;
      if (this.isOpen) {
        this.closePopover();
        return;
      }
      PluginManager.closeAll("pomodoro");
      this.isOpen = true;
      this.refreshTaskOptions();
      pop.inert = false;
      pop.classList.remove("is-hidden");
      const button = document.getElementById("tbPomoBtn");
      button?.classList.add("is-active");
      button?.setAttribute("aria-expanded","true");
      AuroraMotion.play(pop, [pop], true);
    },

    closePopover() {
      if (!this.isOpen) return;
      this.isOpen = false;
      const pop = document.getElementById("tbPomoPopover");
      const button = document.getElementById("tbPomoBtn");
      button?.classList.remove("is-active");
      button?.setAttribute("aria-expanded","false");
      if (!pop) return;
      if (pop.contains(document.activeElement)) button?.focus({preventScroll:true});
      pop.inert = true;
      AuroraMotion.play(pop, [pop], false, () => pop.classList.add("is-hidden"));
    },

    openZen() {
      PluginManager.closeAll("zen");
      this.zenOpen = true;
      document.getElementById("auroraZenOverlay")?.classList.remove("is-hidden");
      this.render();
    },

    closeZen() {
      this.zenOpen = false;
      document.getElementById("auroraZenOverlay")?.classList.add("is-hidden");
    },

    refreshTaskOptions() {
      const sel = document.getElementById("tbPomoTaskSelect");
      if (!sel || typeof DataStore === "undefined" || !DataStore.state || typeof DateUtils === "undefined") return;
      const today = DateUtils.toLocalDateStr();
      const pending = DataStore.getAllItems()
        .filter((it) => !it.completed && (!it.date || it.date >= today))
        .slice(0, 12);
      const prev = this.linkedTaskId;
      sel.innerHTML = `<option value="">Serbest Odaklanma</option>` + pending
        .map((it) => `<option value="${esc(it.id)}">${esc(it.title)}</option>`)
        .join("");
      if (prev && pending.some((it) => it.id === prev)) sel.value = prev;
      else this.linkedTaskId = "";
    },

    startBlock(minutes) {
      if (this.running || ![5,15,25,45,60].includes(minutes)) return;
      this.session=null;
      this.totalSec = this.remainingSec = minutes * 60;
      this.linkedTaskId = "";
      document.querySelectorAll("[data-pomo-min]").forEach(el=>el.classList.toggle("is-selected", +el.dataset.pomoMin===minutes));
      this.refreshTaskOptions();
      this.start();
    },

    start() {
      if (this.running) return;
      if (this.remainingSec <= 0) this.remainingSec = this.totalSec;
      this.session ||= crypto.getRandomValues(new Uint32Array(4)).join("-");
      this.running = true;
      this.render();
      const deadline = this.deadline = Date.now() + this.remainingSec * 1000;
      if (typeof DayPlan !== "undefined") DayPlan.render();
      this.timerId = setInterval(async () => {
        this.remainingSec = Math.min(this.remainingSec,Math.ceil((deadline-Date.now())/1000));
        if (this.remainingSec <= 0) {
          this.remainingSec = 0;
          this.stop();
          this.playChime();
          const mins = Math.round(this.totalSec / 60);
          const api = desktopBridge();
          api?.sendNotification("Odak Süresi Tamamlandı · Aurora", `${mins} dakikalık odak bloğunu tamamladın!`);
          showToast(`${mins} dakikalık odak bloğu tamamlandı`);
        }
        this.render();
      }, 1000);
    },

    stop(reset=false) {
      if(this.running)this.remainingSec=Math.max(0,Math.min(this.remainingSec,Math.ceil((this.deadline-Date.now())/1000)));
      const id=this.session;
      const minutes=reset?0:Math.floor((this.totalSec-this.remainingSec)/60);
      if(id && (reset || minutes)){
        this.write=(this.write||Promise.resolve()).then(async()=>{
          const stats=await desktopBridge()?.recordFocusMinutes?.(minutes,id);
          if(stats){ctx.status.focusStats=stats;ctx.updateStatusBar();this.render()}
        }).catch(()=>showToast("Odak süresi kaydedilemedi"));
      }
      if(reset || !this.remainingSec)this.session=null;
      this.running = false;
      clearInterval(this.timerId);
      this.timerId = null;
      this.render();
      if (typeof DayPlan !== "undefined") DayPlan.render();
    },

    render() {
      const formatted = this.format(this.remainingSec);
      const btnText = document.getElementById("tbPomoBtnText");
      const display = document.getElementById("tbPomoDisplay");
      const zenClock = document.getElementById("zenClockDisplay");
      const startBtn = document.getElementById("tbPomoStartBtn");
      const zenStartBtn = document.getElementById("zenStartBtn");
      const tbBtn = document.getElementById("tbPomoBtn");
      const streak = document.getElementById("tbPomoStreakBadge");
      const zenTask = document.getElementById("zenTaskTitle");
      const zenDone = document.getElementById("zenDoneTaskBtn");

      if (btnText) btnText.textContent = formatted;
      if (display) display.textContent = formatted;
      if (zenClock) zenClock.textContent = formatted;
      if (startBtn) startBtn.textContent = this.running ? "Duraklat" : this.session ? "Devam et" : "Başlat";
      if (zenStartBtn) zenStartBtn.textContent = this.running ? "Duraklat" : this.session ? "Devam et" : "Başlat";
      if (tbBtn) tbBtn.classList.toggle("is-running", this.running);
      if (streak) streak.textContent = `Bugün ${(ctx.status.focusStats && ctx.status.focusStats.minutes) || 0} dk`;
      if (zenTask) {
        const item = this.linkedTaskId && typeof DataStore !== "undefined" && DataStore.state
          ? DataStore.getItemById(this.linkedTaskId)
          : null;
        zenTask.textContent = item ? `Odak Görevi: ${item.title}` : "Serbest Odaklanma";
        if (zenDone) zenDone.style.display = item && !item.completed ? "inline-flex" : "none";
      }
    },
  };

  ctx.AmbientAudio = AmbientAudio;
  ctx.FocusStudio = FocusStudio;
})();
