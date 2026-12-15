use crate::models::{normalize_date, normalize_duration, normalize_priority, normalize_time, tr_fold, Item, UserSettings};
use chrono::{Datelike, Local, NaiveDate, TimeDelta, Timelike};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};

fn time_to_min(t: &str) -> Option<i32> {
    let norm = normalize_time(t);
    if norm.is_empty() {
        return None;
    }
    let (h, m) = norm.split_once(':')?;
    Some(h.parse::<i32>().ok()? * 60 + m.parse::<i32>().ok()?)
}

fn min_to_time(m: i32) -> String {
    let c = m.clamp(0, 23 * 60 + 59);
    format!("{:02}:{:02}", c / 60, c % 60)
}

fn tr_month_name(m: u32) -> &'static str {
    match m {
        1 => "Ocak", 2 => "Şubat", 3 => "Mart", 4 => "Nisan",
        5 => "Mayıs", 6 => "Haziran", 7 => "Temmuz", 8 => "Ağustos",
        9 => "Eylül", 10 => "Ekim", 11 => "Kasım", 12 => "Aralık",
        _ => "",
    }
}

fn collect_exams_in_range(start_str: &str, end_str: &str, items: &[Item], settings: &UserSettings) -> Vec<Value> {
    let mut found: Vec<Value> = Vec::new();
    let mut seen: HashSet<(String, String)> = HashSet::new();

    if settings.role == "student" {
        if let Some(exams) = settings.role_config.get("exams").and_then(|v| v.as_array()) {
            for ex in exams {
                let s = normalize_date(
                    ex.get("startDate")
                        .or_else(|| ex.get("date"))
                        .and_then(|v| v.as_str())
                        .unwrap_or(""),
                );
                let e_raw = normalize_date(ex.get("endDate").and_then(|v| v.as_str()).unwrap_or(""));
                let e = if e_raw.is_empty() { s.clone() } else { e_raw };
                if s.is_empty() || e.as_str() < start_str || s.as_str() > end_str {
                    continue;
                }
                let Ok(mut cur) = NaiveDate::parse_from_str(s.as_str().max(start_str), "%Y-%m-%d") else { continue };
                let Ok(end_d) = NaiveDate::parse_from_str(e.as_str().min(end_str), "%Y-%m-%d") else { continue };
                let course = ex.get("course").and_then(|v| v.as_str()).unwrap_or("Sınav").trim().to_string();
                let ex_type = ex.get("type").and_then(|v| v.as_str()).unwrap_or("Sınav").trim().to_string();
                let time = normalize_time(ex.get("time").and_then(|v| v.as_str()).unwrap_or(""));
                let prio = normalize_priority(ex.get("priority").and_then(|v| v.as_i64()).unwrap_or(0));
                let key_course = tr_fold(&course).chars().take(8).collect::<String>();

                while cur <= end_d {
                    let ds = cur.format("%Y-%m-%d").to_string();
                    if seen.insert((ds.clone(), key_course.clone())) {
                        found.push(json!({
                            "date": ds,
                            "type": ex_type,
                            "course": course,
                            "time": time,
                            "priority": prio,
                            "source": "settings"
                        }));
                    }
                    cur += TimeDelta::days(1);
                }
            }
        }
    }

    for it in items {
        if it.completed || it.date.is_empty() || it.date.as_str() < start_str || it.date.as_str() > end_str {
            continue;
        }
        let fold = tr_fold(&it.title);
        if fold.contains("calis") || fold.contains("hazirlik") || fold.contains("tekrar") || fold.contains("ozet") {
            continue;
        }
        let is_exam = fold.contains("vize") || fold.contains("final") || fold.contains("sinav") || fold.contains("quiz")
            || it.tags.iter().any(|t| tr_fold(t) == "sinav");
        if !is_exam {
            continue;
        }
        let ex_type = if fold.contains("final") { "Final" } else if fold.contains("vize") { "Vize" } else { "Sınav" };
        let key_course: String = fold.chars().take(8).collect();
        if seen.insert((it.date.clone(), key_course)) {
            found.push(json!({
                "date": it.date,
                "type": ex_type,
                "course": it.title,
                "time": it.time,
                "priority": it.priority,
                "source": "item"
            }));
        }
    }

    found.sort_by(|a, b| {
        let da = a.get("date").and_then(|v| v.as_str()).unwrap_or("");
        let db = b.get("date").and_then(|v| v.as_str()).unwrap_or("");
        da.cmp(db)
    });
    found
}

fn compute_exam_week(d_norm: &str, items: &[Item], settings: &UserSettings) -> Value {
    let Ok(dt) = NaiveDate::parse_from_str(d_norm, "%Y-%m-%d") else {
        return Value::Null;
    };
    let mon_offset = dt.weekday().num_days_from_monday() as i64;
    let mon = dt - TimeDelta::days(mon_offset);
    let sun = mon + TimeDelta::days(6);
    let week_exams = collect_exams_in_range(
        &mon.format("%Y-%m-%d").to_string(),
        &sun.format("%Y-%m-%d").to_string(),
        items,
        settings,
    );
    if week_exams.len() < 2 {
        return Value::Null;
    }

    let finals = week_exams
        .iter()
        .filter(|e| tr_fold(e.get("type").and_then(|v| v.as_str()).unwrap_or("")).contains("final"))
        .count();
    let midterms = week_exams
        .iter()
        .filter(|e| tr_fold(e.get("type").and_then(|v| v.as_str()).unwrap_or("")).contains("vize"))
        .count();
    let label = if finals > 0 && finals >= midterms {
        "Final Haftası"
    } else if midterms > 0 {
        "Vize Haftası"
    } else {
        "Sınav Haftası"
    };

    let first_date = week_exams.first().and_then(|e| e.get("date")).and_then(|v| v.as_str()).unwrap_or("");
    let last_date = week_exams.last().and_then(|e| e.get("date")).and_then(|v| v.as_str()).unwrap_or("");
    let day_exams: Vec<Value> = week_exams
        .iter()
        .filter(|e| e.get("date").and_then(|v| v.as_str()) == Some(d_norm))
        .cloned()
        .collect();
    let day_index = week_exams
        .iter()
        .filter(|e| e.get("date").and_then(|v| v.as_str()).unwrap_or("") <= d_norm)
        .count();

    let phase = if d_norm == first_date {
        "start"
    } else if d_norm == last_date {
        "end"
    } else if !day_exams.is_empty() {
        "active"
    } else if d_norm > first_date && d_norm < last_date {
        "gap"
    } else {
        let prev_first = NaiveDate::parse_from_str(first_date, "%Y-%m-%d")
            .map(|d| (d - TimeDelta::days(1)).format("%Y-%m-%d").to_string())
            .unwrap_or_default();
        if d_norm == prev_first { "eve" } else { return Value::Null; }
    };

    let next_exam = week_exams
        .iter()
        .find(|e| e.get("date").and_then(|v| v.as_str()).unwrap_or("") > d_norm)
        .cloned()
        .unwrap_or(Value::Null);

    json!({
        "label": label,
        "phase": phase,
        "total": week_exams.len(),
        "dayIndex": day_index,
        "firstDate": first_date,
        "lastDate": last_date,
        "dayExams": day_exams,
        "nextExam": next_exam
    })
}

pub fn analyze_day_schedule(date_str: &str, items: &[Item], settings: &UserSettings) -> Value {
    let now = Local::now();
    let today_str = now.format("%Y-%m-%d").to_string();
    let d_norm = {
        let n = normalize_date(date_str);
        if n.is_empty() { today_str.clone() } else { n }
    };
    let is_past = d_norm < today_str;
    let is_today = d_norm == today_str;
    let now_min = (now.hour() * 60 + now.minute()) as i32;

    let mut blocks: Vec<Value> = Vec::new();
    let mut all_day_items: Vec<&Item> = Vec::new();

    for it in items.iter().filter(|i| i.date == d_norm) {
        if let Some(sm) = time_to_min(&it.time) {
            let dur = normalize_duration(it.duration_min as i64);
            let em = (sm + dur).min(24 * 60);
            blocks.push(json!({
                "id": it.id,
                "title": it.title,
                "shortLabel": it.short_label,
                "type": it.item_type,
                "date": d_norm,
                "time": min_to_time(sm),
                "endTime": min_to_time(em),
                "startMin": sm,
                "endMin": em,
                "durationMin": dur,
                "priority": it.priority,
                "completed": it.completed,
                "tags": it.tags,
                "conflict": false,
                "duplicate": false
            }));
        } else {
            all_day_items.push(it);
        }
    }

    blocks.sort_by(|a, b| {
        let sa = a["startMin"].as_i64().unwrap_or(0);
        let sb = b["startMin"].as_i64().unwrap_or(0);
        let pa = a["priority"].as_i64().unwrap_or(0);
        let pb = b["priority"].as_i64().unwrap_or(0);
        sa.cmp(&sb).then_with(|| pb.cmp(&pa))
    });

    let mut conflicts: Vec<Value> = Vec::new();
    let mut duplicates: Vec<Value> = Vec::new();
    let len = blocks.len();
    for i in 0..len {
        if blocks[i]["completed"].as_bool().unwrap_or(false) {
            continue;
        }
        for j in (i + 1)..len {
            if blocks[j]["completed"].as_bool().unwrap_or(false) {
                continue;
            }
            let (as_m, ae_m) = (blocks[i]["startMin"].as_i64().unwrap_or(0), blocks[i]["endMin"].as_i64().unwrap_or(0));
            let (bs_m, be_m) = (blocks[j]["startMin"].as_i64().unwrap_or(0), blocks[j]["endMin"].as_i64().unwrap_or(0));
            if as_m < be_m && bs_m < ae_m {
                let ta = blocks[i]["title"].as_str().unwrap_or("").to_string();
                let tb = blocks[j]["title"].as_str().unwrap_or("").to_string();
                let aid = blocks[i]["id"].as_str().unwrap_or("").to_string();
                let bid = blocks[j]["id"].as_str().unwrap_or("").to_string();
                let at = blocks[i]["time"].as_str().unwrap_or("").to_string();
                let bt = blocks[j]["time"].as_str().unwrap_or("").to_string();

                if tr_fold(&ta) == tr_fold(&tb) && (as_m - bs_m).abs() <= 30 {
                    blocks[i]["duplicate"] = Value::Bool(true);
                    blocks[j]["duplicate"] = Value::Bool(true);
                    duplicates.push(json!({
                        "aId": aid, "bId": bid, "aTitle": ta, "bTitle": tb, "time": at
                    }));
                } else {
                    blocks[i]["conflict"] = Value::Bool(true);
                    blocks[j]["conflict"] = Value::Bool(true);
                    conflicts.push(json!({
                        "aId": aid, "bId": bid, "aTitle": ta, "bTitle": tb,
                        "aTime": at, "bTime": bt,
                        "overlapStart": min_to_time(as_m.max(bs_m) as i32),
                        "overlapEnd": min_to_time(ae_m.min(be_m) as i32)
                    }));
                }
            }
        }
    }

    let mut free_slots: Vec<Value> = Vec::new();
    if !is_past {
        let mut cursor = if is_today {
            (((now_min + 15 + 14) / 15) * 15).min(24 * 60)
        } else {
            0
        };
        let mut busy: Vec<(i32, i32)> = blocks
            .iter()
            .filter(|b| !b["completed"].as_bool().unwrap_or(false))
            .map(|b| (b["startMin"].as_i64().unwrap_or(0) as i32, b["endMin"].as_i64().unwrap_or(0) as i32))
            .collect();
        busy.sort_by_key(|x| x.0);
        let mut merged: Vec<(i32, i32)> = Vec::new();
        for (s, e) in busy {
            if let Some(last) = merged.last_mut() {
                if s <= last.1 {
                    last.1 = last.1.max(e);
                    continue;
                }
            }
            merged.push((s, e));
        }
        let mut prev_event = false;
        for (s, e) in merged {
            if s > cursor && (s - cursor) >= 30 {
                free_slots.push(json!({
                    "startMin": cursor,
                    "endMin": s.min(24 * 60),
                    "start": min_to_time(cursor),
                    "end": min_to_time(s.min(24 * 60)),
                    "durationMin": s.min(24 * 60) - cursor,
                    "hasPrevBlock": prev_event
                }));
            }
            if e > cursor {
                cursor = e;
                prev_event = true;
            }
        }
        if cursor < 24 * 60 && (24 * 60 - cursor) >= 30 {
            free_slots.push(json!({
                "startMin": cursor,
                "endMin": 24 * 60,
                "start": min_to_time(cursor),
                "end": "24:00",
                "durationMin": 24 * 60 - cursor,
                "hasPrevBlock": prev_event
            }));
        }
    }

    let exam_busy = collect_exams_in_range(&d_norm, &d_norm, items, settings);
    let exam_week = compute_exam_week(&d_norm, items, settings);
    let active_blocks: Vec<&Value> = blocks.iter().filter(|b| !b["completed"].as_bool().unwrap_or(false)).collect();

    let day_insight = if is_past {
        if !blocks.is_empty() {
            let done_cnt = blocks.iter().filter(|b| b["completed"].as_bool().unwrap_or(false)).count();
            if done_cnt == blocks.len() {
                format!("Bu gündeki {} planın tamamını halletmişsin, eline sağlık.", blocks.len())
            } else {
                format!("Bu günde {} plandan {} tanesi tamamlanmış görünüyor.", blocks.len(), done_cnt)
            }
        } else {
            "Bu geçmiş günde planlanmış bir şey görünmüyor.".to_string()
        }
    } else if let Some(c0) = conflicts.first() {
        format!(
            "{} civarında '{}' ile '{}' üst üste biniyor; istersen birini başka bir saate alalım.",
            c0["overlapStart"].as_str().unwrap_or(""),
            c0["aTitle"].as_str().unwrap_or(""),
            c0["bTitle"].as_str().unwrap_or("")
        )
    } else if let Some(d0) = duplicates.first() {
        format!(
            "{} saatinde '{}' iki kez görünüyor; fazlalığı silebilirsin.",
            d0["time"].as_str().unwrap_or(""),
            d0["aTitle"].as_str().unwrap_or("")
        )
    } else if !exam_busy.is_empty() {
        let course = exam_busy[0]["course"].as_str().unwrap_or("Sınav");
        let ex_t = exam_busy[0]["type"].as_str().unwrap_or("sınav");
        if let Some(lbl) = exam_week.get("label").and_then(|v| v.as_str()) {
            let tot = exam_week["total"].as_u64().unwrap_or(2);
            format!("{lbl} ({tot} sınav) — bugün {course} ({ex_t}) var, temponu dengeli tut.")
        } else {
            format!("Bugün {course} ({ex_t}) var; kendini yormadan kısa bir gözden geçirmenin ardından dinlenmen iyi gelir.")
        }
    } else if let Some(first) = active_blocks.first() {
        let t = first["time"].as_str().unwrap_or("");
        let title = first["title"].as_str().unwrap_or("");
        if active_blocks.len() == 1 {
            format!("{t} saatinde '{title}' var; günün geri kalanı oldukça sakin görünüyor.")
        } else {
            format!("Önünde {t} saatindeki '{title}' ile başlayan {} plan var; tempon dengeli.", active_blocks.len())
        }
    } else if is_today {
        "Bugün için planlanmış bir şey yok; günü dilediğin gibi sakin geçirebilirsin.".to_string()
    } else {
        "Bu gün şimdilik tamamen boş; dilediğin gibi şekillendirebilirsin.".to_string()
    };

    json!({
        "ok": true,
        "date": d_norm,
        "isPast": is_past,
        "blocks": blocks,
        "allDayItems": all_day_items,
        "conflicts": conflicts,
        "duplicates": duplicates,
        "freeSlots": free_slots,
        "examBusy": exam_busy,
        "examWeek": exam_week,
        "shiftBusy": [],
        "leaveBusy": [],
        "dayInsight": day_insight
    })
}

pub fn find_best_free_slot(
    duration_min: i32,
    target_date: &str,
    items: &[Item],
    settings: &UserSettings,
    priority: i32,
    exclude_id: &str,
) -> Value {
    let dur = normalize_duration(duration_min as i64);
    let today_str = Local::now().format("%Y-%m-%d").to_string();
    let start_str = {
        let n = normalize_date(target_date);
        if n.is_empty() || n < today_str { today_str.clone() } else { n }
    };
    let base_dt = NaiveDate::parse_from_str(&start_str, "%Y-%m-%d")
        .unwrap_or_else(|_| Local::now().date_naive());
    let filtered: Vec<Item> = items.iter().filter(|i| i.id != exclude_id).cloned().collect();

    let instr = tr_fold(&settings.ai_personal_instructions);
    let prefers_morning = instr.contains("sabah") || instr.contains("09:00");
    let prefers_evening = instr.contains("aksam") || instr.contains("gece");

    let mut cands: Vec<(f64, String, String, String, String)> = Vec::new();
    for offset in 0..4i64 {
        let cand_dt = base_dt + TimeDelta::days(offset);
        let cand_date = cand_dt.format("%Y-%m-%d").to_string();
        let analysis = analyze_day_schedule(&cand_date, &filtered, settings);
        let load = analysis["blocks"]
            .as_array()
            .map(|a| a.iter().filter(|b| !b["completed"].as_bool().unwrap_or(false)).count())
            .unwrap_or(0) as f64;
        let has_exam = analysis["examBusy"].as_array().map(|a| !a.is_empty()).unwrap_or(false);

        if let Some(slots) = analysis["freeSlots"].as_array() {
            for slot in slots {
                let s_min = slot["startMin"].as_i64().unwrap_or(0) as i32;
                let e_min = slot["endMin"].as_i64().unwrap_or(0) as i32;
                if e_min - s_min < dur {
                    continue;
                }
                let has_prev = slot["hasPrevBlock"].as_bool().unwrap_or(false);
                let mut earliest = if has_prev && e_min - (s_min + 15) >= dur { s_min + 15 } else { s_min };
                earliest = ((earliest + 14) / 15) * 15;
                if earliest + dur > e_min {
                    earliest = s_min;
                }
                let mut starts = vec![earliest];
                for anchor in [9 * 60, 14 * 60, 19 * 60] {
                    if anchor > earliest && anchor + dur <= e_min {
                        starts.push(anchor);
                    }
                }
                for st in starts {
                    let hr = st / 60;
                    let mut score = 100.0 - (offset as f64) * 18.0 - load * 4.0;
                    if has_exam { score -= 45.0; }
                    if (9..=12).contains(&hr) {
                        score += if priority >= 2 || prefers_morning { 12.0 } else { 6.0 };
                    } else if (14..=17).contains(&hr) {
                        score += 9.0;
                    } else if (18..=20).contains(&hr) {
                        score += if prefers_evening { 10.0 } else { 2.0 };
                    } else if !(8..22).contains(&hr) {
                        score -= 48.0;
                    }
                    let reason = if offset == 0 {
                        "Çakışmasız ilk uygun saat".to_string()
                    } else {
                        format!("{} {} en ferah aralık", cand_dt.day(), tr_month_name(cand_dt.month()))
                    };
                    cands.push((score, cand_date.clone(), min_to_time(st), min_to_time(st + dur), reason));
                }
            }
        }
    }

    cands.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal).then_with(|| a.1.cmp(&b.1)).then_with(|| a.2.cmp(&b.2)));

    if cands.is_empty() {
        let fb_date = (base_dt + TimeDelta::days(1)).format("%Y-%m-%d").to_string();
        return json!({
            "ok": true,
            "slot": {
                "date": fb_date,
                "time": "10:00",
                "endTime": min_to_time(10 * 60 + dur),
                "durationMin": dur,
                "reason": "Ertesi sabah ilk uygun saat"
            },
            "alternatives": []
        });
    }

    let to_obj = |c: &(f64, String, String, String, String)| {
        json!({
            "score": (c.0 * 10.0).round() / 10.0,
            "date": c.1,
            "time": c.2,
            "endTime": c.3,
            "durationMin": dur,
            "reason": c.4
        })
    };
    let alts: Vec<Value> = cands.iter().skip(1).take(3).map(to_obj).collect();
    json!({
        "ok": true,
        "slot": to_obj(&cands[0]),
        "alternatives": alts
    })
}

pub fn suggest_conflict_resolutions(date_str: &str, items: &[Item], settings: &UserSettings) -> Value {
    let d_norm = {
        let n = normalize_date(date_str);
        if n.is_empty() { Local::now().format("%Y-%m-%d").to_string() } else { n }
    };
    let analysis = analyze_day_schedule(&d_norm, items, settings);
    let Some(conflicts) = analysis["conflicts"].as_array() else {
        return json!({ "ok": true, "date": d_norm, "proposals": [] });
    };
    if conflicts.is_empty() {
        return json!({ "ok": true, "date": d_norm, "proposals": [] });
    }

    let mut working = items.to_vec();
    let mut moved: HashSet<String> = HashSet::new();
    let mut proposals: Vec<Value> = Vec::new();

    for c in conflicts {
        let a_id = c["aId"].as_str().unwrap_or("");
        let b_id = c["bId"].as_str().unwrap_or("");
        let by_id: HashMap<String, Item> = working.iter().map(|i| (i.id.clone(), i.clone())).collect();
        let (Some(a), Some(b)) = (by_id.get(a_id), by_id.get(b_id)) else { continue };

        let (mover, anchor) = if a.priority >= b.priority { (b.clone(), a.clone()) } else { (a.clone(), b.clone()) };
        if !moved.insert(mover.id.clone()) {
            continue;
        }
        let dur = normalize_duration(mover.duration_min as i64);
        let res = find_best_free_slot(dur, &d_norm, &working, settings, mover.priority, &mover.id);
        let slot = &res["slot"];
        let to_date = slot["date"].as_str().unwrap_or(&d_norm).to_string();
        let to_time = slot["time"].as_str().unwrap_or("10:00").to_string();
        let to_end = slot["endTime"].as_str().unwrap_or("11:00").to_string();

        if let Some(w) = working.iter_mut().find(|x| x.id == mover.id) {
            w.date = to_date.clone();
            w.time = to_time.clone();
        }
        proposals.push(json!({
            "itemId": mover.id,
            "title": mover.title,
            "fromDate": d_norm,
            "fromTime": mover.time,
            "toDate": to_date,
            "toTime": to_time,
            "toEndTime": to_end,
            "durationMin": dur,
            "reason": format!("'{}' ile çakışma giderildi", anchor.title)
        }));
    }

    json!({ "ok": true, "date": d_norm, "proposals": proposals })
}
