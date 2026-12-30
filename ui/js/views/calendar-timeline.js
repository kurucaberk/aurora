Object.assign(CalendarView, {
  nextEventSummary(block, classifications = []) {
    const title = String(block.title || "").trim();
    if (Regions.en()) return block.time+" · "+title;
    const folded = title.toLocaleLowerCase("tr-TR").replace(/[^\p{L}\p{N}]+/gu," ").trim();
    const kinds = [
      ["dinner", "akşam yemeğiniz", /(?:^| )(?:akşam yeme[ğg]i|dinner)(?: |$)/],
      ["lunch", "öğle yemeğiniz", /(?:^| )(?:öğle yemeği|lunch)(?: |$)/],
      ["flight", "uçuşunuz", /(?:^| )(?:uçuş(?:u|um)?|uçak|flight)(?: |$)/],
      ["meeting", "toplantınız", /(?:^| )(?:toplantı(?:sı|m)?|meeting|standup)(?: |$)/],
      ["meetup", "buluşmanız", /(?:^| )(?:buluşma(?:sı|m)?|buluşuyoruz)(?: |$)/],
      ["appointment", "randevunuz", /(?:^| )randevu(?:su|m)?(?: |$)/],
      ["lesson", "dersiniz", /(?:^| )ders(?:i|im)?(?: |$)/],
      ["exam", "sınavınız", /(?:^| )sınav(?:ı|ım)?(?: |$)/],
      ["training", "antrenmanınız", /(?:^| )antrenman(?:ı|ım)?(?: |$)/]
    ];
    const tag = Array.isArray(classifications) && classifications.find(row => row?.title === title)?.kind;
    const kind = kinds.find(([key]) => key === tag) ||
      (!tag && !/iptal|hazırlı|bilet|rezervasyon/u.test(folded) && kinds.find(([, , pattern]) => pattern.test(folded)));
    const hour = "Saat " + block.time;
    if (!kind) return hour + " · " + title;
    const name = kind[1];
    const simple = [name, "toplantı", "uçuş", "buluşma", "akşam yemeği", "öğle yemeği", "randevu", "ders", "sınav", "antrenman"].includes(folded);
    return hour + " · " + name[0].toLocaleUpperCase("tr-TR") + name.slice(1) + " var" + (simple ? "." : " — " + title);
  },

  computeLocalDaySchedule(dateStr, filtered=false) {
    const dNorm = dateStr || DateUtils.toLocalDateStr();
    const dayItems = DataStore.getItemsByDate(dNorm).filter(it=>!filtered || CalendarLayers.visible(it));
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
        if (b.startMin >= a.endMin) break; // Sorted by start time.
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

    const mmDd = dNorm.slice(5, 10);
    const restKeywords = ["tatil", "yilbasi", "bayram", "izin", "dinlen", "mola", "gezi", "seyahat", "dogum gun"];
    const restAllDay = activeAllDay.find((it) => {
      const f = DateTimeParser.normalize(it.title || "");
      return restKeywords.some((k) => f.includes(k)) || (it.tags || []).some((t) => ["tatil", "dinlenme", "mola", "seyahat"].includes(t));
    });
    const holidayLabel = clientCtx.holiday?.planningName || (restAllDay ? restAllDay.title : "");
    const isNewYear = mmDd === "01-01" || DateTimeParser.normalize(holidayLabel).includes("yilbasi");

    let nextEvent = null;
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
        nextEvent = upcoming[0];
        dayInsight = this.nextEventSummary(nextEvent);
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
      dayInsight, nextEvent,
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
    // The ambient summary has its own transition and doesn't affect the grid.
    return JSON.stringify([data.date, data.blocks, data.allDayItems, data.freeSlots,
      data.conflicts, data.duplicates, data.examBusy, data.shiftBusy, data.leaveBusy]);
  },

  async refreshSmartSchedule(forceRedraw = false) {
    const targetDate = this.selectedDate;
    const reqId = ++this._scheduleReqId;
    if(CalendarLayers.hidden.size)return;
    try {
      await DataStore.whenWritesSettled();
      if (reqId !== this._scheduleReqId || targetDate !== this.selectedDate) return;
      const data = await AuroraApi.schedule.getDay(targetDate);
      if (!data || !data.ok || reqId !== this._scheduleReqId || targetDate !== this.selectedDate) return;
      if (Router.currentView !== "calendar") {
        ViewScheduler.dirty.calendar = true;
        return;
      }
      const prevSig = this._scheduleSignature(this._lastScheduleData);
      const nextSig = this._scheduleSignature(data);
      // Keep the local event selection and its holiday/exam safeguards after native refresh.
      const local = this._lastScheduleData;
      if (local?._local && local.date === targetDate && !data.conflicts?.length && !data.duplicates?.length && !data.examBusy?.length) {
        data.nextEvent = local.nextEvent;
        data.dayInsight = local.dayInsight;
      }
      this._lastScheduleData = data;
      if (!forceRedraw && prevSig === nextSig) {
        if (typeof AmbientAiManager !== "undefined") AmbientAiManager.renderCalendarBar();
        return;
      }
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
        const r = await AuroraApi.schedule.resolveConflicts(this.selectedDate);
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
    const holiday = !CalendarLayers.hidden.has("Ulusal") && typeof HolidayEngine !== "undefined" ? HolidayEngine.getHolidayForDate(dateStr) : null;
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
    const canvasEl = $("calTlCanvas");
    if (canvasEl) canvasEl.style.height = `${totalH}px`;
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
      // Keep the exact minute. Hide only the guide that would touch the red dot.
      const rows = $("calTlCanvas").querySelectorAll(".cal-tl-hour-row");
      track.querySelectorAll(".cal-tl-gridline").forEach((line, i) => {
        const near = Math.abs(i * ROW_H - clampedTop) < 8;
        line.classList.toggle("is-near-now", near);
        rows[i]?.classList.toggle("is-near-now", near);
        rows[i]?.classList.toggle("is-past-hour", (START_HOUR + i + 1) * 60 <= nowMin);
      });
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

    // Native schedule blocks may omit source. Resolve projected occurrences by day and id.
    const milestones = new Map(DataStore.getItemsByDate(this.selectedDate).filter(CalendarLayers.visible)
      .filter(it => Annual.kind(it) === "anniversary").map(it => [it.id, it]));
    const decorate = blocks => (Array.isArray(blocks) ? blocks : []).map(block => {
      const occurrence = milestones.get(block.id);
      return occurrence ? {...block, anniversary:true, title:Annual.displayTitle(occurrence)} : block;
    });
    const blocks = decorate(data?.blocks);
    const allDay = decorate(data?.allDayItems);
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
        `<button type="button" class="cal-tl-allday-chip is-allday-item${it.anniversary ? " is-anniversary" : ""}" data-tl-allday-id="${escapeHtml(it.id)}" title="${isPastDay ? escapeHtml(it.title) : "Düzenlemek veya saat eklemek için tıkla"}" ${isPastDay ? "disabled" : ""}>` +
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

    const keepExpanded = sameDate && !!pane.querySelector(".day-overview.expanded");
    pane.innerHTML = `
      <div class="cal-tl-header">
        <strong class="cal-tl-date-title">${escapeHtml(DateUtils.formatLongTurkish(this.selectedDate))}</strong>
        <div class="cal-tl-header-right">
          ${!isPastDay ? `<span class="cal-tl-multi-hint" title="Birden fazla saat seçmek için sürükle veya Shift+Tıkla">Sürükle / Shift+Tıkla: Çoklu saat</span>` : ""}
          <span class="cal-tl-summary${isPastDay ? " is-past" : ""}${exams.length ? " is-exam-day" : ""}">${escapeHtml(summaryText)}</span>
        </div>
      </div>
      ${allDayHtml}
      <div class="day-overview">
        <div class="day-rail" aria-label="Günün saatleri" role="group"></div>
        <button type="button" class="day-expand" aria-expanded="false" aria-controls="calTlScroll">Saatleri göster</button>
      </div>
      <div class="cal-tl-scroll${isPastDay ? " is-past-day" : ""}" id="calTlScroll">
        <div class="cal-tl-canvas" id="calTlCanvas">
          <div class="cal-tl-hours">
            ${Array.from({ length: END_HOUR - START_HOUR }, (_, idx) => {
              const h = START_HOUR + idx;
              const isPastHr = isPastDay || (isToday && (h * 60 + 59) < nowMin);
              return `<div class="cal-tl-hour-row${isPastHr ? " is-past-hour" : ""}"><span>${String(h).padStart(2, "0")}:00</span></div>`;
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

        hit.setAttribute("aria-label", hStr + " için plan ekle");
        hit.addEventListener("click", e => {
          if (e.detail && !hit.touchInput) return;
          if (this._isHourSelectable(h)) this.applyTimelineSelection(h,h,{focusTitle:true,silent:false});
        });
        hit.addEventListener("pointerdown", (e) => {
          hit.touchInput = e.pointerType === "touch";
          if (hit.touchInput) return;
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

    if (isToday) this.tickNowLine();

    // Place overlapping timed blocks into parallel side-by-side columns
    const activeSorted = [...blocks].sort((a, b) => a.startMin - b.startMin);
    // Only simultaneous events need to share width. Account for the minimum label height.
    const placements = [];
    let group;
    for (const block of activeSorted) {
      if (!group || block.startMin >= group.end) group = { ends: [], end: 0 };
      let colIdx = group.ends.findIndex(end => end <= block.startMin);
      if (colIdx < 0) colIdx = group.ends.length;
      group.ends[colIdx] = Math.max(block.endMin, block.startMin + 38 * 60 / ROW_H);
      group.end = Math.max(group.end, group.ends[colIdx]);
      placements.push({ block, colIdx, group });
    }
    placements.forEach(({ block, colIdx, group }) => {
      const colCount = group.ends.length;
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
        (block.anniversary ? " is-anniversary" : "") +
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
        el.tabIndex = 0;
        el.setAttribute("role","button");
        el.setAttribute("aria-label", block.time + " " + (block.anniversary ? "Yıl dönümü · " : "") + block.title + " · Düzenle");
        el.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            this.loadForEdit(block.id);
          }
        });
        el.addEventListener("click", e => {
          if (el.touchInput || !e.detail) this.loadForEdit(block.id);
        });
        el.addEventListener("pointerdown", (e) => {
          el.touchInput = e.pointerType === "touch";
          if (el.touchInput) return;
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
          let frame=0, visualY=0;
          const settleAt=y=>{
            el.style.top=y+"px";
            el.style.translate="";
            const delta=topPx+visualY-y;
            if(moved && Math.abs(delta)>.5)AuroraFeedback.play(el,[{translate:"0 "+delta+"px"},{translate:"0 0"}],155);
          };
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
            visualY=Math.max((minAllowed-origStartMin)*ROW_H/60,Math.min((maxAllowed-origStartMin)*ROW_H/60,dy));
            el.style.translate="0 "+visualY+"px";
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
            cancelAnimationFrame(frame);
            cancelAnimationFrame(autoScrollRaf);
            window.removeEventListener("pointermove", onMove, true);
            window.removeEventListener("pointerup", onUp, true);
            window.removeEventListener("pointercancel", onCancel, true);
            window.removeEventListener("keydown", onKey, true);
            el.classList.remove("is-dragging-block");
            track.classList.remove("is-dragging-range");
          };

          const onMove = (ev) => {
            lastClientY=ev.clientY;
            if(frame)return;
            frame=requestAnimationFrame(()=>{
            frame=0;
            const wasMoved = moved;
            updateDragVisual(lastClientY);
            if (!wasMoved && moved && scrollEl) {
              autoScrollRaf = requestAnimationFrame(tickEdgeScroll);
            }
            });
          };

          const onCancel = () => {
            cleanup();
            settleAt(topPx);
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

          const onUp = (ev) => {
            if(frame || moved)updateDragVisual(ev.clientY);
            cleanup();
            settleAt(topPx+(curStartMin-origStartMin)*ROW_H/60);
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
    const overview = pane.querySelector(".day-overview");
    if (overview && scrollEl) {
      const rail = overview.querySelector(".day-rail");
      const expand = overview.querySelector(".day-expand");
      const mobile = matchMedia("(max-width: 768px)");
      const toggle = open => {
        overview.classList.toggle("expanded", open);
        expand.setAttribute("aria-expanded", String(open));
        expand.textContent = open ? "Saatleri gizle" : "Saatleri göster";
      };
      toggle(keepExpanded);
      expand.onclick = () => toggle(!overview.classList.contains("expanded"));
      const groups = new Map();
      for (const b of activeSorted) {
        const key = b.startMin;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(b);
      }
      for (const [minute, records] of groups) {
        const marker = document.createElement("button");
        marker.type = "button";
        marker.className = "day-pin";
        marker.style.left = Math.max(2,Math.min(98,100 * (minute - START_HOUR*60)/((END_HOUR-START_HOUR)*60))) + "%";
        const clock = document.createElement("time");
        clock.textContent = records[0].time;
        const lines = document.createElement("span");
        for (const entry of records) {
          const line = document.createElement("span");
          line.textContent = entry.title + (entry.conflict ? " · Çakışma" : "");
          lines.append(line);
        }
        marker.append(clock, lines);
        marker.title = records[0].time + " · " + records.map(b => b.title).join(", ");
        marker.setAttribute("aria-label", marker.title + " · Saati göster");
        marker.onclick = () => {
          toggle(true);
          if (mobile.matches) {
            pane.querySelectorAll(".cal-tl-hour-row")[Math.floor(minute / 60) - START_HOUR]?.scrollIntoView({block:"center"});
          } else scrollEl.scrollTop = Math.max(0, (minute/60 - START_HOUR)*ROW_H - 38);
        };
        rail.appendChild(marker);
      }
      const scale=document.createElement("div");
      scale.className="day-scale";
      scale.setAttribute("aria-hidden","true");
      for(let hour=0;hour<=24;hour+=3){
        const tick=document.createElement("span");
        tick.textContent=String(hour).padStart(2,"0");
        tick.style.left=hour/24*100+"%";
        scale.append(tick);
      }
      rail.after(scale);
      rail.classList.toggle("empty",!groups.size);
      if (!groups.size) {
        const empty = document.createElement("p");
        empty.className = "day-empty";
        empty.textContent = "Bu gün için saatli plan yok.";
        overview.prepend(empty);
      }
    }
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
    const localSched = this.computeLocalDaySchedule(this.selectedDate,true);
    this._renderedDate = this.selectedDate;
    this._lastScheduleData = localSched;
    this.syncCalendarModeUi();
    if (this.viewMode === "month") {
      this.renderGrid();
      this._gridDirty = false;
    } else {
      this._gridDirty = true;
      if (this.viewMode === "timeline") this.renderTimeline(localSched);
    }
    this.renderDetail();
    this.renderConflictBanner(localSched);
    this.renderMobileUpcoming();
    this.refreshSmartSchedule();
  },
});
