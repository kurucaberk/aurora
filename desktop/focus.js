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
    icons: { SVG_CHECK, SVG_CLOSE, SVG_SPARKLE, SVG_RAIN, SVG_WIND, SVG_COFFEE, SVG_PULSE },
  } = ctx;

  /* Offline WebAudio Ambient Sound Synthesizer */
  const AmbientAudio = {
    ctx: null,
    activeType: "",
    gainNode: null,
    nodes: [],
    volume: 0.35,

    stop() {
      this.nodes.forEach((n) => {
        try { n.stop && n.stop(); } catch (_) {}
        try { n.disconnect && n.disconnect(); } catch (_) {}
      });
      this.nodes = [];
      this.activeType = "";
      this._syncButtons();
    },

    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, Number(v)));
      if (this.gainNode && this.ctx) {
        this.gainNode.gain.setTargetAtTime(this.volume * 0.28, this.ctx.currentTime, 0.08);
      }
    },

    toggle(type) {
      if (this.activeType === type) return this.stop();
      this.play(type);
    },

    play(type) {
      this.stop();
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state === "suspended") this.ctx.resume();

      const ctx = this.ctx;
      const master = ctx.createGain();
      master.gain.value = this.volume * 0.28;
      master.connect(ctx.destination);
      this.gainNode = master;
      this.nodes.push(master);

      if (type === "drone") {
        [110, 164.81, 220].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = freq;
          g.gain.value = idx === 0 ? 0.35 : idx === 1 ? 0.16 : 0.1;
          osc.connect(g);
          g.connect(master);
          osc.start();
          this.nodes.push(osc, g);
        });
      } else {
        const bufferSize = ctx.sampleRate * 3;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        if (type === "brown") {
          let lastOut = 0;
          for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            data[i] = (lastOut + 0.02 * white) / 1.02;
            lastOut = data[i];
            data[i] *= 3.2;
          }
        } else {
          let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
          for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + white * 0.0555179;
            b1 = 0.99332 * b1 + white * 0.0750759;
            b2 = 0.96900 * b2 + white * 0.1538520;
            b3 = 0.86650 * b3 + white * 0.3104856;
            b4 = 0.55000 * b4 + white * 0.5329522;
            b5 = -0.7616 * b5 - white * 0.0168980;
            data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.06;
            b6 = white * 0.115926;
          }
        }
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const filter = ctx.createBiquadFilter();
        if (type === "rain") {
          filter.type = "bandpass";
          filter.frequency.value = 1150;
          filter.Q.value = 0.55;
        } else if (type === "brown") {
          filter.type = "lowpass";
          filter.frequency.value = 420;
        } else {
          filter.type = "lowpass";
          filter.frequency.value = 880;
        }
        src.connect(filter);
        filter.connect(master);
        src.start();
        this.nodes.push(src, filter);
      }

      this.activeType = type;
      this._syncButtons();
    },

    _syncButtons() {
      document.querySelectorAll("[data-ambient-sound]").forEach((b) => {
        b.classList.toggle("is-active", b.getAttribute("data-ambient-sound") === this.activeType);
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
            <span>Çevrimdışı Ortam Sesi</span>
            <button type="button" class="btn-link" id="tbAmbientStopBtn" style="font-size:11px;padding:1px 6px;">Durdur</button>
          </div>
          <div class="tb-ambient-grid">
            <button type="button" class="tb-ambient-btn" data-ambient-sound="rain">${SVG_RAIN}<span>Yağmur</span></button>
            <button type="button" class="tb-ambient-btn" data-ambient-sound="brown">${SVG_WIND}<span>Rüzgar</span></button>
            <button type="button" class="tb-ambient-btn" data-ambient-sound="cafe">${SVG_COFFEE}<span>Kafe</span></button>
            <button type="button" class="tb-ambient-btn" data-ambient-sound="drone">${SVG_PULSE}<span>Nabız</span></button>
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
          this.totalSec = mins * 60;
          this.remainingSec = this.totalSec;
          pop.querySelectorAll("[data-pomo-min]").forEach((b) => b.classList.toggle("is-selected", b === btn));
          this.render();
        });
      });

      document.getElementById("tbPomoTaskSelect")?.addEventListener("change", (e) => {
        this.linkedTaskId = e.target.value || "";
        this.render();
      });

      document.getElementById("tbPomoStartBtn")?.addEventListener("click", () => (this.running ? this.stop() : this.start()));
      document.getElementById("tbPomoResetBtn")?.addEventListener("click", () => {
        this.stop();
        this.remainingSec = this.totalSec;
        this.render();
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
        AmbientAudio.setVolume((Number(e.target.value) || 35) / 100);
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
        if (this.isOpen && !pop.contains(e.target) && !e.target.closest("#tbPomoBtn")) {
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
      pop.classList.remove("is-hidden");
      document.getElementById("tbPomoBtn")?.classList.add("is-active");
    },

    closePopover() {
      this.isOpen = false;
      document.getElementById("tbPomoPopover")?.classList.add("is-hidden");
      document.getElementById("tbPomoBtn")?.classList.remove("is-active");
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

    start() {
      if (this.running) return;
      if (this.remainingSec <= 0) this.remainingSec = this.totalSec;
      this.running = true;
      this.render();
      this.timerId = setInterval(async () => {
        this.remainingSec -= 1;
        if (this.remainingSec <= 0) {
          this.remainingSec = 0;
          this.stop();
          this.playChime();
          const mins = Math.round(this.totalSec / 60);
          const api = desktopBridge();
          if (api && api.recordFocusMinutes) {
            const updated = await api.recordFocusMinutes(mins);
            if (updated) {
              ctx.status.focusStats = updated;
              ctx.updateStatusBar();
            }
          }
          api?.sendNotification("Odak Süresi Tamamlandı • Aurora", `${mins} dakikalık odak bloğunu tamamladın!`);
          showToast(`${mins} dakikalık odak bloğu tamamlandı`);
        }
        this.render();
      }, 1000);
    },

    stop() {
      this.running = false;
      clearInterval(this.timerId);
      this.timerId = null;
      this.render();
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
      if (startBtn) startBtn.textContent = this.running ? "Duraklat" : "Başlat";
      if (zenStartBtn) zenStartBtn.textContent = this.running ? "Duraklat" : "Başlat";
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
