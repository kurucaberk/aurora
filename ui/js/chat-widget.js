/**
 * Aurora Mascot & Floating AI Chat Widget
 * Uses AuroraApi.ai.chat for backend communication.
 */
const AuroraChatWidget = (() => {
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

  function _escape(str) {
    if (typeof escapeHtml === "function") return escapeHtml(str);
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function getSnowmanSvg() {
    return window.SeasonalAtmosphere?.getSnowmanSvg ? window.SeasonalAtmosphere.getSnowmanSvg() : "";
  }

  function getAuroraStarSvg() {
    return window.SeasonalAtmosphere?.getAuroraStarSvg ? window.SeasonalAtmosphere.getAuroraStarSvg() : "";
  }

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
        if (!btn.classList.contains("is-hopping")) {
          btn.classList.add("is-hopping");
          btn.addEventListener("animationend", () => btn.classList.remove("is-hopping"), {once:true});
        }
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
        const data = await AuroraApi.ai.chat({
          message: text,
          history: historyPayload,
        });
        typingEl.remove();

        const reply = data && data.reply ? String(data.reply) : "Bir yanıt oluşturulamadı.";
        const actions = Array.isArray(data?.actions) ? data.actions : [];
        this.history.push({ role: "assistant", content: reply, actions });
        this._saveSessionHistory();
        this._appendMessage("assistant", reply, actions);
      } catch (_) {
        typingEl.remove();
        this._appendMessage("assistant", "Aurora yapay zekâ servisine ulaşılamadı. Lütfen bağlantını kontrol edip tekrar dener misin?");
      } finally {
        this.isSending = false;
        if (sendBtn) sendBtn.disabled = false;
        document.getElementById("auroraChatInput")?.focus();
      }
    },
  };


  return ChatWidget;
})();
window.AuroraChatWidget = AuroraChatWidget;
